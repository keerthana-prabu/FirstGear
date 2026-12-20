// Phase 7D live integration tests (D7A-D7C):
// - Admin parent account search (no unrelated users, no phone/role leaks)
// - Admin link & unlink parent on learner_profiles
// - Non-admin (unauth, learner, instructor, parent) denied from linking/unlinking
// - Rejects non-parent user role and self-linking
// - Parent portal reflects link/unlink immediately

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startThrowawayPocketBase,
  runSeedScript,
  apiFetch,
  randomEmail,
  randomPassword,
  tinyPdfFile,
  tinyPngFile,
} from './harness.js';
import { PocketBaseAdapter } from '../src/borm/PocketBaseAdapter.js';
import { BaseModel } from '../src/borm/index.js';
import { login, register, logout } from '../src/services/authService.js';
import { saveProfile } from '../src/services/learnerService.js';
import { fetchParentAccounts, linkParentToProfile } from '../src/services/adminService.js';
import { fetchLinkedLearners } from '../src/services/parentService.js';

describe('Phase 7D live admin parent-linking suite', () => {
  let ctx;
  const learner = { email: randomEmail('p7dL'), password: randomPassword(), name: 'Karan L', phone: '9876546101' };
  const parent = { email: randomEmail('p7dP'), password: randomPassword(), name: 'Meera Parent', phone: '9876546102' };

  let learnerId;
  let parentId;
  let profileId;
  let learnerTok;
  let parentTok;
  let instTok;
  let adminTok;

  async function authToken(identity, password) {
    const r = await apiFetch('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: { identity, password },
    });
    assert.equal(r.ok, true, `auth failed for ${identity}: ${r.status} ${r.text}`);
    return { token: r.json.token, id: r.json.record.id };
  }

  before(async () => {
    ctx = await startThrowawayPocketBase();
    const seedRes = await runSeedScript(ctx);
    assert.equal(seedRes.status, 0, `seed failed: ${seedRes.stderr}`);
    BaseModel.setAdapter(new PocketBaseAdapter({ url: ctx.url }));

    const uL = await register({ ...learner, passwordConfirm: learner.password });
    learnerId = uL.id;
    learnerTok = (await authToken(learner.email, learner.password)).token;
    const prof = await saveProfile(null, {
      dob: '2004-06-01',
      address: 'Kothrud, Pune',
      files: { id_proof: tinyPdfFile('id.pdf'), photo: tinyPngFile('p.png') },
    });
    profileId = prof.id;
    logout();

    adminTok = (await authToken('admin@firstgear.test', ctx.seedUserPassword)).token;
    instTok = (await authToken('meena@firstgear.test', ctx.seedUserPassword)).token;

    const pRes = await apiFetch('/api/collections/users/records', {
      method: 'POST',
      token: adminTok,
      body: { ...parent, passwordConfirm: parent.password, role: 'parent' },
    });
    assert.equal(pRes.status, 200, pRes.text);
    parentId = pRes.json.id;
    parentTok = (await authToken(parent.email, parent.password)).token;
  });

  after(async () => {
    logout();
    if (ctx) await ctx.cleanup();
  });

  it('D7A blocks non-admin access to parent search and link/unlink endpoints', async () => {
    for (const tok of [undefined, learnerTok, instTok, parentTok]) {
      const searchRes = await apiFetch('/api/fg/admin/parents', { token: tok });
      const linkRes = await apiFetch('/api/fg/admin/link-parent', {
        method: 'POST',
        token: tok,
        body: { profile: profileId, parent: parentId },
      });
      const expected = tok ? 403 : 401;
      assert.equal(searchRes.status, expected);
      assert.equal(linkRes.status, expected);
    }
    console.log('D7A EVIDENCE: unauth=401 learner/inst/parent=403 on both routes');
  });

  it('D7B returns only parent role accounts with minimal fields (id, name, email)', async () => {
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const allParents = await fetchParentAccounts('');
    assert.ok(allParents.some((p) => p.id === parentId));
    assert.ok(!allParents.some((p) => p.id === learnerId));
    const sample = allParents.find((p) => p.id === parentId);
    assert.equal(sample.name, 'Meera Parent');
    assert.equal('phone' in sample, false);
    assert.equal('role' in sample, false);

    const filtered = await fetchParentAccounts('meera parent');
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, parentId);
    console.log(`D7B EVIDENCE: found=${allParents.length} filtered=${filtered.length} noPhone/Role=true`);
  });

  it('D7C validates role, links and unlinks parent, and updates parent portal access immediately', async () => {
    // Reject linking a learner account as parent.
    const badRole = await apiFetch('/api/fg/admin/link-parent', {
      method: 'POST',
      token: adminTok,
      body: { profile: profileId, parent: learnerId },
    });
    assert.equal(badRole.status, 400);

    // Before linking, parent sees 0 learners and gets 403 on direct detail.
    await login(parent.email, parent.password);
    assert.equal((await fetchLinkedLearners()).length, 0);
    assert.equal((await apiFetch(`/api/fg/parent/learner/${learnerId}`, { token: parentTok })).status, 403);

    // Admin links parent.
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const linked = await linkParentToProfile({ profileId, parentId });
    assert.equal(linked.parentId, parentId);
    assert.equal(linked.parentName, 'Meera Parent');

    // Parent now sees linked learner and can read detail.
    await login(parent.email, parent.password);
    const visible = await fetchLinkedLearners();
    assert.equal(visible.length, 1);
    assert.equal(visible[0].id, learnerId);
    assert.equal((await apiFetch(`/api/fg/parent/learner/${learnerId}`, { token: parentTok })).status, 200);

    // Admin unlinks parent.
    await login('admin@firstgear.test', ctx.seedUserPassword);
    const unlinked = await linkParentToProfile({ profileId, parentId: '' });
    assert.equal(unlinked.parentId, '');

    // Parent loses access immediately.
    await login(parent.email, parent.password);
    assert.equal((await fetchLinkedLearners()).length, 0);
    assert.equal((await apiFetch(`/api/fg/parent/learner/${learnerId}`, { token: parentTok })).status, 403);

    console.log('D7C EVIDENCE: nonParent=400, before=0/403, linked=1/200, unlinked=0/403');
  });
});
