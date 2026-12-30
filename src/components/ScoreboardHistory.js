import React from 'react';

// Updating a name or the live score does not change completed matches.
export default React.memo(function ScoreboardHistory({ history, language, t }) {
  return (
    <section className="toepen-card">
      <h2>{t.history}</h2>
      {history.length === 0 ? (
        <p>{t.noHistory}</p>
      ) : (
        <div className="history-list">
          {history.map((item) => (
            <article key={item.id}>
              <p><strong>{new Date(item.finishedAt).toLocaleString(language === 'nl' ? 'nl-NL' : 'en-US')}</strong> · {t.endScore} {item.targetScore}</p>
              <ol>
                {item.results.map((row) => (
                  <li key={`${item.id}-${row.name}-${row.place}`}>
                    #{row.place} {row.name} ({row.score})
                  </li>
                ))}
              </ol>
            </article>
          ))}
        </div>
      )}
    </section>
  );
});
