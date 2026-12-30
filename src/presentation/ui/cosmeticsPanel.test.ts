import { beforeEach, describe, expect, it } from 'vitest';
import { resetLocaleForTests, setLocale } from '../../i18n';
import { cosmeticsSkinCopy } from './cosmeticsPanel';
import { installMemoryStorage } from '../../test/memoryStorage';

beforeEach(() => {
  installMemoryStorage();
  resetLocaleForTests();
});

describe('cosmetics copy', () => {
  it('translates a skin name and blurb without changing the id', () => {
    setLocale('es');
    const copy = cosmeticsSkinCopy('skin_brutes_scrap');
    expect(copy.name).toBe('Desfile de Chatarra');
    expect(copy.blurb).toContain('Brutos');
    expect(copy.blurb).not.toContain('Junkyard');
    expect(cosmeticsSkinCopy('missing').name).toBe('missing');
  });
});
