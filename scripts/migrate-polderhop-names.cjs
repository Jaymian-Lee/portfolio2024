'use strict';
// Run only from the private Portfolio runtime, stdin: ordered JSON array of
// {id,name} from the isolated Polderhop auth.users. No emails/passwords/tokens.
const {createHash}=require('node:crypto');
const {createClient}=require('@redis/client');
const hash=s=>createHash('sha256').update(s).digest('hex');
const nameKey=n=>'polderhop:name:'+hash(n.normalize('NFKC').toLowerCase());
const player=id=>hash('polderhop-account:'+id);
const valid=/^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,16}[\p{L}\p{N}]$/u;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
// Same invariant as kv.polderhopName. Existing passkey owner always wins.
const assign=`
local assigned=redis.call('GET',KEYS[3])
if assigned and assigned~=KEYS[1] then return 2 end
local owner=redis.call('GET',KEYS[1])
if owner and owner~=KEYS[2] then
 if not assigned then
  redis.call('SET',KEYS[5],ARGV[1],'NX')
  if redis.call('GET',KEYS[4])==ARGV[1] then redis.call('DEL',KEYS[4]) end
  redis.call('SET',KEYS[2],ARGV[3])
 end
 return 0
end
redis.call('SET',KEYS[1],KEYS[2])
redis.call('SET',KEYS[3],KEYS[1])
redis.call('SET',KEYS[4],ARGV[1])
redis.call('SET',KEYS[2],ARGV[2])
return 1`;
async function main(){
 const input=[];for await(const chunk of process.stdin)input.push(chunk);
 const rows=JSON.parse(Buffer.concat(input));
 if(!Array.isArray(rows)||rows.some(r=>!uuid.test(r.id)))throw Error('invalid input');
 const client=createClient({url:process.env.REDIS_URL,RESP:2,disableOfflineQueue:true});
 client.on('error',()=>{});
 await client.connect();
 const totals={accounts:rows.length,claimed:0,conflicts:0,already:0,unnamed:0};
 try{
  for(const row of rows){
   const id=player(row.id),profile='polderhop:profile:'+id,alias='polderhop:pilotname:'+id,claimed='polderhop:claimed:'+id;
   const candidate=await client.get(alias)||row.name;
   if(!candidate||!valid.test(candidate)){totals.unnamed++;continue;}
   const name=String(candidate);
   const fallback=require(process.cwd()+'/backend/polderhop/identity').guestName(id,'pilot');
   const keys=[nameKey(name),profile,claimed,alias,'polderhop:previous-name:'+id];
   const status=Number(await client.sendCommand(['EVAL',assign,'5',...keys,name,JSON.stringify({name,provider:'supabase'}),JSON.stringify({name:fallback,provider:'supabase'})]));
   totals[status===1?'claimed':status===0?'conflicts':'already']++;
  }
 }finally{await client.quit();}
 console.log(JSON.stringify(totals));
}
main().catch(()=>{console.error('Polderhop name migration failed');process.exitCode=1;});
