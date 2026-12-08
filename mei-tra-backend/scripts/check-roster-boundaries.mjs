import { readdir, readFile } from 'node:fs/promises';
import ts from 'typescript';

const root = new URL('../src/', import.meta.url);
const owners = new Map([
  ['persistRoster', ['services/game-state.service.ts']],
  ['persistRoomRoster', ['services/game-state-manager.service.ts']],
  ['reconcileRuntimeRoster', ['services/game-state.service.ts']],
  ['reconcileRoster', ['services/game-state.service.ts']],
  ['reconcileRoomHost', ['services/game-state.service.ts']],
  ['electHost', ['domain/host-election.ts']],
  ['applyPlayerConnectionState', ['services/disconnect-gateway-effects.service.ts']],
  ['registerSeatToken', ['services/game-state.service.ts', 'services/player-connection-manager.service.ts']],
  ['detachSeatOccupant', ['services/game-state.service.ts', 'services/player-connection-manager.service.ts']],
  ['updateRoomStatus', []],
  ['upsertRuntimeSeat', []],
  ['reconcileWaitingRoomPlayers', []],
]);
const errors = [];
async function inspect(directory = '') {
  for (const entry of await readdir(new URL(directory, root), { withFileTypes: true })) {
    const file = directory + entry.name;
    if (entry.name === '__tests__') continue;
    if (entry.isDirectory()) { await inspect(file + '/'); continue; }
    if (!file.endsWith('.ts') || file.endsWith('.spec.ts')) continue;
    const source = ts.createSourceFile(file, await readFile(new URL(file, root), 'utf8'), ts.ScriptTarget.Latest, true);
    function fail(node, message) {
      errors.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${message}`);
    }
    function visit(node) {
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : '';
        const allowed = owners.get(name);
        if (allowed && !allowed.includes(file)) fail(node, `${name} must use the canonical roster commit, not a separate write path`);
      }
      if (ts.isBinaryExpression(node) && !file.startsWith('repositories/') && file !== 'domain/room-lifecycle.ts') {
        if ([node.left, node.right].some(n => ts.isPropertyAccessExpression(n) && n.expression.getText(source) === 'RoomStatus')) {
          fail(node, 'Room lifecycle decisions belong in domain/room-lifecycle.ts');
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
}
await inspect();
if (errors.length) throw new Error(errors.join('\n'));
console.log('Room lifecycle and roster writers follow their canonical boundaries.');
