// The quiz is Dutch. Keep the route back to the Lab in the visitor's language.
export const flightLink = (language) =>
  'https://polderhop.jaymian-lee.nl/' + (language === 'en' ? '?lab=en' : '');
