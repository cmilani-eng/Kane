// t() is synchronous, so tests load every catalog up front.
import { LOCALES, loadLocale } from './index';

await Promise.all(LOCALES.map(loadLocale));
