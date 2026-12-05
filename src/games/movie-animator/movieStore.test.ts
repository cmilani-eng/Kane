import { describe, expect, it } from 'vitest';
import { addActor, emptyMovie, setActorSpeech, setTitle } from './movieRules';
import {
  STORAGE_KEY,
  emptyLibrary,
  keepPrivate,
  loadLibrary,
  postMovie,
  privateOnly,
  saveLibrary,
} from './movieStore';

function memory(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('movieStore', () => {
  it('starts empty and round-trips a private movie', () => {
    const storage = memory();
    expect(loadLibrary(storage)).toEqual(emptyLibrary());

    let movie = emptyMovie('2d', 'park');
    movie = addActor(movie, 'character', 'blue', 0.4, 0.7, 's1')!;
    movie = setTitle(movie, 'Blue stroll');
    const library = keepPrivate(emptyLibrary(), movie);
    saveLibrary(library, storage);

    const loaded = loadLibrary(storage);
    expect(loaded.privateMovies).toHaveLength(1);
    expect(loaded.privateMovies[0]!.title).toBe('Blue stroll');
    expect(loaded.privateMovies[0]!.visibility).toBe('private');
    expect(loaded.postedMovies).toHaveLength(0);
    expect(storage.getItem(STORAGE_KEY)).toContain('Blue stroll');
  });

  it('posts a movie into the gallery and keeps a private copy', () => {
    let movie = emptyMovie('3d', 'city');
    movie = addActor(movie, 'character', 'strong', 0.5, 0.6, 'b1')!;
    movie = setTitle(movie, 'Strong town');
    const library = postMovie(emptyLibrary(), movie);
    expect(library.postedMovies).toHaveLength(1);
    expect(library.privateMovies).toHaveLength(1);
    expect(library.postedMovies[0]!.visibility).toBe('posted');
    expect(library.postedMovies[0]!.actors[0]!.variant).toBe('strong');
    expect(privateOnly(library)).toHaveLength(0);
  });

  it('keeps spoken lines when a movie is saved and loaded', () => {
    const storage = memory();
    let movie = emptyMovie('2d', 'beach');
    movie = addActor(movie, 'character', 'red', 0.3, 0.7, 'talk')!;
    movie = setActorSpeech(movie, 'talk', 0, 'hey');
    saveLibrary(keepPrivate(emptyLibrary(), movie), storage);
    const loaded = loadLibrary(storage).privateMovies[0]!;
    expect(loaded.actors[0]!.keys[0]!.say).toBe('hey');
  });

  it('reports whether the library write stuck', () => {
    const storage = memory();
    expect(saveLibrary(emptyLibrary(), storage)).toBe(true);
    expect(saveLibrary(emptyLibrary(), null)).toBe(false);
  });

  it('ignores corrupted storage instead of throwing', () => {
    const storage = memory();
    storage.setItem(STORAGE_KEY, '{not-json');
    expect(loadLibrary(storage)).toEqual(emptyLibrary());
    storage.setItem(STORAGE_KEY, JSON.stringify({ privateMovies: [{ id: 1 }], postedMovies: 'x' }));
    expect(loadLibrary(storage)).toEqual(emptyLibrary());
  });
});
