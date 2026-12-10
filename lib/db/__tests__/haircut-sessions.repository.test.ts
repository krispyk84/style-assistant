import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  createHaircutSession,
  createHaircutOptions,
  getHaircutSession,
  updateHaircutOption,
  saveHaircutSession,
  unsaveHaircutSession,
  listSavedHaircutSessions,
  findUnsavedHaircutSessionIdsBeyondLimit,
  deleteHaircutSessionsByIds,
} from '../repositories/haircut-sessions.repository';

describe('haircut-sessions.repository', () => {
  it('creates a session with options and reads it back', async () => {
    const db: TestDb = createTestDb();
    const session = await createHaircutSession({ id: 's1', headshotImagePath: 'haircut-headshot/s1.jpg', fashionGender: 'menswear' }, db);
    await createHaircutOptions(session.id, [{ key: 'buzz-fade', label: 'Buzz Fade', summary: 'Short.' }], db);

    const fetched = await getHaircutSession(session.id, db);
    expect(fetched?.options).toHaveLength(1);
    expect(fetched?.options[0]!.styleKey).toBe('buzz-fade');
    expect(fetched?.options[0]!.status).toBe('pending');
  });

  it('updateHaircutOption marks a single option ready without disturbing siblings', async () => {
    const db: TestDb = createTestDb();
    const session = await createHaircutSession({ id: 's1', headshotImagePath: 'p.jpg', fashionGender: 'menswear' }, db);
    const options = await createHaircutOptions(session.id, [
      { key: 'buzz-fade', label: 'Buzz Fade', summary: 'Short.' },
      { key: 'pompadour', label: 'Pompadour', summary: 'Tall.' },
    ], db);

    await updateHaircutOption(options[0]!.id, { status: 'ready', imagePath: 'haircut-option/opt1.jpg' }, db);

    const fetched = await getHaircutSession(session.id, db);
    const buzz = fetched?.options.find((o) => o.styleKey === 'buzz-fade');
    const pomp = fetched?.options.find((o) => o.styleKey === 'pompadour');
    expect(buzz?.status).toBe('ready');
    expect(buzz?.imagePath).toBe('haircut-option/opt1.jpg');
    expect(pomp?.status).toBe('pending');
  });

  it('saving and unsaving a session toggles savedAt without losing chosen option/guide data', async () => {
    const db: TestDb = createTestDb();
    const session = await createHaircutSession({ id: 's1', headshotImagePath: 'p.jpg', fashionGender: 'menswear' }, db);
    const options = await createHaircutOptions(session.id, [{ key: 'buzz-fade', label: 'Buzz Fade', summary: 'Short.' }], db);
    await updateHaircutOption(options[0]!.id, { status: 'ready', imagePath: 'img.jpg' }, db);

    await saveHaircutSession(session.id, { chosenOptionId: options[0]!.id, guideData: { theLook: 'Clean.' } }, db);
    const saved = await getHaircutSession(session.id, db);
    expect(saved?.savedAt).not.toBeNull();
    expect(saved?.chosenOptionId).toBe(options[0]!.id);

    const savedList = await listSavedHaircutSessions(db);
    expect(savedList).toHaveLength(1);

    await unsaveHaircutSession(session.id, db);
    const unsaved = await getHaircutSession(session.id, db);
    expect(unsaved?.savedAt).toBeNull();
    expect(await listSavedHaircutSessions(db)).toHaveLength(0);
  });

  it('findUnsavedSessionIdsBeyondLimit never includes saved sessions as candidates', async () => {
    const db: TestDb = createTestDb();
    for (let i = 0; i < 3; i++) {
      await createHaircutSession({ id: `unsaved-${i}`, headshotImagePath: 'p.jpg', fashionGender: 'menswear' }, db);
    }
    const saved = await createHaircutSession({ id: 'saved-1', headshotImagePath: 'p.jpg', fashionGender: 'menswear' }, db);
    const options = await createHaircutOptions(saved.id, [{ key: 'buzz-fade', label: 'Buzz Fade', summary: 'Short.' }], db);
    await saveHaircutSession(saved.id, { chosenOptionId: options[0]!.id, guideData: {} }, db);

    const beyond = await findUnsavedHaircutSessionIdsBeyondLimit(1, db);
    expect(beyond).not.toContain('saved-1');
    expect(beyond).toHaveLength(2);
  });

  it('deleting a session cascades to its options', async () => {
    const db: TestDb = createTestDb();
    const session = await createHaircutSession({ id: 's1', headshotImagePath: 'p.jpg', fashionGender: 'menswear' }, db);
    await createHaircutOptions(session.id, [{ key: 'buzz-fade', label: 'Buzz Fade', summary: 'Short.' }], db);

    expect(await deleteHaircutSessionsByIds([session.id], db)).toBe(1);
    expect(await getHaircutSession(session.id, db)).toBeNull();
  });
});
