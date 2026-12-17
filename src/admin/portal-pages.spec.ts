import { load } from 'cheerio';
import { loginPage, accountPage, passwordPage } from './portal-pages';
// Brand, form panel and footer must be siblings. Otherwise the brand's flex
// layout squeezes every authentication screen into one horizontal row.
it.each([
  ['login', loginPage('qa')],
  ['account', accountPage('qa')],
  ['change', passwordPage('qa', 'change')],
  ['reset', passwordPage('qa', 'reset')],
  ['forgot', passwordPage('qa', 'forgot')],
])('keeps the %s form outside the logo flex container', (_, html) => {
  const $ = load(html);
  expect($('main.auth > .brand').length).toBe(1);
  expect($('main.auth > .panel').length).toBe(1);
  expect($('main.auth > .foot').length).toBe(1);
  expect($('.brand .panel, .brand .foot').length).toBe(0);
});
