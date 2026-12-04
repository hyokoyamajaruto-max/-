import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDriveSearchQuery,
  formatDriveFileSize,
  parseGameSavePayload,
  serializeGameSavePayload,
} from './googleDrive.ts';

test('buildDriveSearchQuery escapes single quotes and applies category filters', () => {
  const all = buildDriveSearchQuery("pilot's log", 'all');
  assert.equal(all, "trashed = false and name contains 'pilot\\'s log'");

  const saves = buildDriveSearchQuery('', 'saves');
  assert.match(saves, /trashed = false/);
  assert.match(saves, /stardust-ark-save/);

  const videos = buildDriveSearchQuery('intro', 'videos');
  assert.match(videos, /name contains 'intro'/);
  assert.match(videos, /mimeType contains 'video\/'/);
});

test('formatDriveFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatDriveFileSize(undefined), '—');
  assert.equal(formatDriveFileSize('512'), '512 B');
  assert.equal(formatDriveFileSize('2048'), '2.0 KB');
  assert.equal(formatDriveFileSize(1024 * 1024 * 3.5), '3.50 MB');
});

test('serializeGameSavePayload and parseGameSavePayload round-trip valid save snapshots', () => {
  const serialized = serializeGameSavePayload({
    bestScore: 14820.6,
    selectedWeapon: 'scatter',
    lastScore: 4200,
    lastWave: 4,
    lastKills: 68,
    savedAt: '2026-12-04T02:15:00.000Z',
  });
  const parsed = parseGameSavePayload(JSON.parse(JSON.stringify(serialized)));
  assert.ok(parsed);
  assert.equal(parsed.bestScore, 14821);
  assert.equal(parsed.selectedWeapon, 'scatter');
  assert.equal(parsed.lastWave, 4);
  assert.equal(parseGameSavePayload({ app: 'other-app', bestScore: 100 }), null);
});
