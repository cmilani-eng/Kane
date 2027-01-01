import { describe, expect, it } from 'vitest';
import { addActor, addCue, emptyMovie, movieCues, setActorSpeech, setMusic, setTitle } from './movieRules';
import {
  STORAGE_KEY,
  emptyLibrary,
  keepPrivate,
  loadLibrary,
  postMovie,
  privateOnly,
  renameMovie,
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

  it('renames a movie, leaving the posted copy as it went to the board', () => {
    const movie = emptyMovie('2d');
    const kept = renameMovie(keepPrivate(emptyLibrary(), movie), movie.id, 'Mine');
    expect(kept.privateMovies[0]?.title).toBe('Mine');

    const posted = renameMovie(postMovie(emptyLibrary(), movie), movie.id, 'New name');
    expect(posted.privateMovies[0]?.title).toBe('New name');
    expect(posted.postedMovies[0]?.title).toBe('');

    // Once newer movies push the private copy out, the posted one is all there is to rename.
    const alone = renameMovie({ privateMovies: [], postedMovies: posted.postedMovies }, movie.id, 'Later');
    expect(alone.postedMovies[0]?.title).toBe('Later');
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

  it('keeps music, effects and typed lines, and drops what it does not recognise', () => {
    const storage = memory();
    let movie = emptyMovie('2d', 'studio');
    movie = addActor(movie, 'character', 'red', 0.3, 0.7, 'talk')!;
    movie = setActorSpeech(movie, 'talk', 0, { text: 'Pizza time' });
    movie = setMusic(movie, 'funk');
    movie = addCue(movie, 'confetti', 2, 0.4, 0.3)!;
    saveLibrary(keepPrivate(emptyLibrary(), movie), storage);
    const loaded = loadLibrary(storage).privateMovies[0]!;
    expect(loaded.music).toBe('funk');
    expect(movieCues(loaded)).toEqual([{ t: 2, x: 0.4, y: 0.3, fx: 'confetti' }]);
    expect(loaded.actors[0]!.keys[0]!.text).toBe('Pizza time');

    // A file edited by hand: an unknown track and effect, and a line the filter would refuse.
    const raw = JSON.parse(storage.getItem(STORAGE_KEY)!);
    const stored = raw.privateMovies[0];
    stored.music = 'polka';
    stored.cues = [{ t: 1, x: 0.5, y: 0.5, fx: 'laser' }, { t: 'soon', x: 0.5, y: 0.5, fx: 'boom' }];
    stored.actors[0].keys[0].text = 'shit';
    storage.setItem(STORAGE_KEY, JSON.stringify(raw));
    const edited = loadLibrary(storage).privateMovies[0]!;
    expect(edited.music).toBeUndefined();
    expect(movieCues(edited)).toEqual([]);
    expect(edited.actors[0]!.keys[0]!.text).toBeUndefined();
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
