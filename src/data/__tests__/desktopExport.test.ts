import { describe, expect, it } from 'vitest';
import staticJson from '../../../desktop/core/data/static.json';
import { buildDesktopStatic } from '../desktopExport';

describe('données de l\'appli de bureau', () => {
  it('desktop/core/data/static.json est à jour (sinon : npm run export-desktop-data)', () => {
    expect(staticJson).toEqual(JSON.parse(JSON.stringify(buildDesktopStatic())));
  });
});
