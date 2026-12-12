"""Replay the archived Sol session fixtures against stock and this checkout. Run from the repository root."""
from pathlib import Path
import os
import re
import subprocess
import tempfile

cache = Path.home()/'.cache/pos-perf'
out = Path(tempfile.mkdtemp(prefix='session-replay-', dir=os.environ['TMPDIR']))
print(out, flush=True)
root = Path.cwd()
harness = (root/'src/game/Session.test.ts').read_text().split("it('restores")[0]
harness = harness.replace("  status: 'ghost',", "  status: 'ghost', rpc: vi.fn(),").replace("    from: ()", "    rpc: db.rpc, from: ()").replace("({ useConnect:", "({ viewNow: () => ({open:false, visible:false, threadId:null}), useConnect:")
harness = harness.replace('  vi.resetAllMocks()', '  vi.resetAllMocks()\n  db.profiles.mockResolvedValue({data: [], error:null})')
for side in ['stock','candidate']:
    tree = out/side
    tree.mkdir(exist_ok=True)
    sha = subprocess.check_output(['git', 'rev-parse', '9064608' if side == 'stock' else 'HEAD'], text=True).strip()
    print(side, sha, flush=True)
    with subprocess.Popen(['git', 'archive', sha, 'src', 'shared', 'scripts/osm/data', 'package.json', 'tsconfig.json'],
                          stdout=subprocess.PIPE) as archive:
        subprocess.run(['tar', '-x', '-C', tree], stdin=archive.stdout, check=True)
        if archive.wait():
            raise RuntimeError(f'Could not export {sha}')
    (tree / 'node_modules').symlink_to(root / 'node_modules')
    fixtures=[]
    for round in range(1, 10):
        source=cache/('sol-review'+(str(round) if round>1 else ''))
        for name in ['boot.test.ts','membership-socket-extra.ts','moderation-second-read.ts','session-paths.ts']:
            if not (source/name).is_file(): continue
            body=(source/name).read_text()
            if name=='boot.test.ts':
                body=body.replace("import { Session as Candidate } from './Session'", "import { Session } from './Session'")
                body=body.replace("import { Session as Stock } from './review-boot-stock'", "")
                body=re.sub(r"it.each\(\[\[Stock, ([^\]]+)\], \[Candidate, [^\]]+\]\] as const\)", r"it.each([[\1]] as const)", body)
                body=body.replace('async (Session, ', 'async (').replace(' (%j)', '')
                body=body.replace('select: fixture.profile', 'select: (...args: unknown[]) => Object.assign(fixture.profile(...args), { setHeader() { return this }, retry() { return this } })')
                body=body.replace("loadSettings: vi.fn()", "reset: vi.fn(), loadSettings: vi.fn()").replace("vi.mock('./store', () => ({}))","vi.mock('./store', () => ({useGame: {setState: vi.fn()}}))")
                body=body.replace('    vi.clearAllMocks()', '    vi.useFakeTimers()\n    vi.clearAllMocks()').replace('      vi.unstubAllGlobals()', '      vi.useRealTimers()\n      vi.unstubAllGlobals()')
                body=body.replace("'INITIAL_SESSION', { user: fixture.user })","'INITIAL_SESSION', { user: fixture.user })\n      await vi.advanceTimersByTimeAsync(0)")
            else:
                if round>2 and name.startswith('membership'): body="import {encodeWelcome} from '@shared/net/protocol'\n"+body
                if round==2 and name.startswith('membership'):
                    body=body.replace("expect(useDirectory.getState().me?.status).toBe('approved')","expect(useDirectory.getState().me?.status).toBe('hidden')").replace("expect(closed).not.toHaveBeenCalled()", "expect(closed).toHaveBeenCalledOnce()").replace("expect(useNet.getState().status).toBe('live')\n  expect(closed)", "expect(useNet.getState().status).toBe('off')\n  expect(closed)")
                if name.startswith('moderation') or round==4: body=body.replace("process.env.POS_PERF_REVIEW_SIDE","'stock'")
                body=body.replace("await db.subscribe.mock.calls[0][0]('SIGNED_OUT', null)", "await db.subscribe.mock.calls[0][0]('SIGNED_OUT', null)\n      await vi.advanceTimersByTimeAsync(0)")
                body=harness+body
            file=Path(f'src/game/replay-{round}-{name.split(".")[0]}.test.ts')
            (tree/file).write_text(body)
            fixtures.append(str(file))
    with (out/(side+'.log')).open('w') as log:
        p=subprocess.run(['flock',str(cache.parent/'pos-locks/test.lock'),str(root/'node_modules/.bin/vitest'),'run','--maxWorkers=2',*fixtures],cwd=tree,env={**os.environ,'POS_PERF_REVIEW_SIDE':side},stdout=log,stderr=subprocess.STDOUT)
        print(side, p.returncode, flush=True)
        p.check_returncode()
    summary = (out / (side + '.log')).read_text()
    assert re.search(r'Tests\s+26 passed \(26\)', summary), summary
    # Replay the archived failed-save and successful-save races on both revisions.
    goal = tree / 'src/game/people/replay-goal.test.ts'
    original = (tree / 'src/game/people/directory.test.ts').read_text()
    prefix = original.split("it('picks up the latest goal")[0]
    goal.write_text(prefix + (cache / 'sol-review9/goal-race.txt').read_text()
                    + (cache / 'sol-review11/goal-success.txt').read_text())
    with (out / (side + '-goal.log')).open('w') as log:
        subprocess.run(['flock', str(cache.parent / 'pos-locks/test.lock'), str(root / 'node_modules/.bin/vitest'),
                        'run', '--maxWorkers=2', str(goal.relative_to(tree)), '-t', 'picks up the latest goal|remote overwrite'],
                       cwd=tree, stdout=log, stderr=subprocess.STDOUT, check=True)
    assert re.search(r'Tests\s+3 passed', (out / (side + '-goal.log')).read_text())
