import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createApi } from './api.mjs';
import { randomUUID } from 'node:crypto';

test(
  'parent and child accounts, isolation, rewards, emoji-only profiles and sessions',
  { skip: !process.env.PIP_TEST_DATABASE_URL, timeout: 120000 },
  async () => {
    const delivered = [],
      spoken = [];
    const api = createApi({
      generateVoice: async (text) => {
        spoken.push(text);
        return Buffer.from('RIFF test WAV');
      },
      databaseUrl: process.env.PIP_TEST_DATABASE_URL,
      secure: false,
      childPictureKey: 'a'.repeat(64),
      resetOrigin: 'https://pip.example.test',
      sendResetEmail: async (to, link) => {
        delivered.push({ to, link });
      },
    });
    const root = express();
    root.use('/api', api);
    const server = await new Promise((resolve) => {
      const s = root.listen(0, '127.0.0.1', () => resolve(s));
    });
    const origin = 'http://127.0.0.1:' + server.address().port;
    function client() {
      let cookie = '';
      return async function call(path, body, status = 200) {
        const response = await fetch(origin + '/api' + path, {
          method: body === undefined ? 'GET' : 'POST',
          headers: {
            Origin: origin,
            ...(cookie ? { Cookie: cookie } : {}),
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        const set = response.headers.get('set-cookie');
        if (set) cookie = set.split(';')[0];
        const data = await ((path.startsWith('/media/') || path === '/speech') && response.ok
          ? response.arrayBuffer()
          : response.json());
        assert.equal(response.status, status, path + ': ' + JSON.stringify(data));
        return data;
      };
    }
    const parent = client(),
      other = client(),
      kid = client(),
      kid2 = client(),
      secondParent = client();
    const seq = ['🐱', '🦊', '🐸', '🦄', '🐙', '🐼'];
    const replacement = ['🐝', '🐢', '🍉'];
    const parentEmail = randomUUID() + '@example.test';
    const password = 'test-password-only-12345';
    const image =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2sAAAAASUVORK5CYII=';
    try {
      assert.equal((await parent('/session')).user, null);
      await parent('/speech', { text: 'Arbitrary anonymous text' }, 401);
      await parent('/speech', { text: 'Tap three pictures in order.' });
      await parent('/speech', { text: 'Tap three pictures in order.' });
      assert.deepEqual(spoken, ['Tap three pictures in order.']);
      await parent(
        '/register',
        { email: parentEmail, password, name: 'Test parent', family: 'Test family' },
        201,
      );
      assert.equal((await parent('/session')).user.role, 'parent');
      await parent('/speech', { text: 'Hello Pip' });
      assert.equal(spoken.at(-1), 'Hello Pip');
      await parent('/speech', { text: 'Hello Pip' });
      assert.equal(spoken.filter((t) => t === 'Hello Pip').length, 1);
      await Promise.all([
        parent('/speech', { text: 'Concurrent speech' }),
        parent('/speech', { text: 'Concurrent speech' }),
      ]);
      assert.equal(spoken.filter((t) => t === 'Concurrent speech').length, 1);
      await parent('/speech', { text: 'x'.repeat(241) }, 400);
      assert.equal((await parent('/session')).user.show_speaker_buttons, true);
      await parent('/speaker-buttons', { show: false });
      assert.equal((await parent('/session')).user.show_speaker_buttons, false);

      await other(
        '/register',
        {
          email: randomUUID() + '@example.test',
          password,
          name: 'Other parent',
          family: 'Other family',
        },
        201,
      );
      const allBefore = await parent(
        '/items',
        { kind: 'chore', scope: 'all', name: 'Family chore before children', points: 5 },
        201,
      );
      assert.equal(allBefore.assignmentIds.length, 0);
      assert.equal((await parent('/dashboard')).choreLibrary[0].id, allBefore.choreId);
      const ch = await parent('/children', { name: 'Test child', pictures: seq, emoji: '🐱' }, 201);
      const child2 = await parent('/children', { name: 'Other child', emoji: '🐢' }, 201);
      const setup = await parent('/children/setup-code', { childId: child2.id });
      await other('/children/setup-code', { childId: child2.id }, 404);
      await kid2('/child-setup', { code: setup.code, pictures: replacement });
      await kid2('/child-setup', { code: setup.code, pictures: replacement }, 400);
      assert.deepEqual(
        (await parent('/children/reveal-picture', { childId: child2.id, parentPassword: password }))
          .pictures,
        replacement,
      );
      await other(
        '/children/reveal-picture',
        { childId: child2.id, parentPassword: password },
        404,
      );
      await parent(
        '/children/reveal-picture',
        { childId: child2.id, parentPassword: 'incorrect' },
        400,
      );
      await kid2('/children/reveal-picture', { childId: child2.id, parentPassword: password }, 403);
      await other('/dashboard?child=' + ch.id, undefined, 404);
      await other(
        '/items',
        { kind: 'chore', childId: ch.id, name: 'Not allowed', points: 100 },
        404,
      );
      await kid('/login', { role: 'child', login: ch.login, pictures: seq });
      await kid2('/login', { role: 'child', login: child2.login, pictures: replacement });
      assert.equal((await kid('/session')).user.id, ch.id);
      await kid('/speaker-buttons', { show: false }, 403);
      assert.equal((await kid('/session')).user.show_speaker_buttons, undefined);

      assert.equal((await kid('/dashboard?child=' + child2.id)).child.id, ch.id);
      await kid('/items', { kind: 'chore', childId: ch.id, name: 'Not allowed', points: 100 }, 403);
      await kid('/settings', { childId: ch.id, requireChoreApproval: false }, 403);
      const firstAll = (await kid('/dashboard')).chores.find(
        (x) => x.chore_id === allBefore.choreId,
      );
      const secondAll = (await kid2('/dashboard')).chores.find(
        (x) => x.chore_id === allBefore.choreId,
      );
      assert.ok(firstAll && secondAll);
      assert.notEqual(firstAll.id, secondAll.id);
      const familyDashboard = await parent('/dashboard?child=' + ch.id);
      const familyAssignments = familyDashboard.familyAssignments;
      assert.deepEqual(
        new Set(familyDashboard.familyBalances.map((x) => x.child_id)),
        new Set([ch.id, child2.id]),
      );
      assert.equal((await kid('/dashboard')).familyBalances, undefined);
      assert.equal((await other('/dashboard')).familyBalances.length, 0);
      assert.ok(familyAssignments.some((x) => x.id === firstAll.id && x.child_id === ch.id));
      assert.ok(familyAssignments.some((x) => x.id === secondAll.id && x.child_id === child2.id));
      assert.equal((await kid('/dashboard')).familyAssignments, undefined);
      assert.equal((await other('/dashboard')).familyAssignments.length, 0);
      await parent('/chores/archive', { id: allBefore.choreId });
      assert.equal((await kid('/dashboard')).chores.length, 0);
      const multi = await parent(
        '/items',
        {
          kind: 'chore',
          scope: 'selected',
          childIds: [ch.id, child2.id],
          name: 'Selected children',
          points: 3,
        },
        201,
      );
      assert.equal(multi.assignmentIds.length, 2);
      await other('/chores/archive', { id: multi.choreId }, 404);
      assert.ok((await kid('/dashboard')).chores.some((x) => x.chore_id === multi.choreId));
      assert.ok((await kid2('/dashboard')).chores.some((x) => x.chore_id === multi.choreId));
      const multi1 = (await kid('/dashboard')).chores.find((x) => x.chore_id === multi.choreId),
        multi2 = (await kid2('/dashboard')).chores.find((x) => x.chore_id === multi.choreId);
      await kid('/complete', { id: multi1.id });
      await kid2('/complete', { id: multi2.id });
      const allApprovals = (await parent('/dashboard?child=' + ch.id)).familyApprovals;
      assert.equal(allApprovals.chores.length, 2);
      assert.deepEqual(
        new Set(allApprovals.chores.map((x) => x.child_id)),
        new Set([ch.id, child2.id]),
      );
      assert.ok(allApprovals.chores.every((x) => x.child_name && x.currency_id));
      assert.equal(
        (await parent('/dashboard?child=' + child2.id)).familyApprovals.chores.length,
        2,
      );
      assert.equal((await other('/dashboard')).familyApprovals.chores.length, 0);
      assert.equal((await kid('/dashboard')).familyApprovals, undefined);
      for (const x of allApprovals.chores) await parent('/review', { id: x.id, approve: false });
      assert.equal((await parent('/dashboard')).familyApprovals.chores.length, 0);
      await parent('/chores/archive', { id: multi.choreId });
      const allAfter = await parent(
        '/items',
        { kind: 'chore', scope: 'all', name: 'All current children', points: 4 },
        201,
      );
      assert.equal(allAfter.assignmentIds.length, 2);
      const edit = {
        id: allAfter.choreId,
        name: 'Updated daily task',
        points: 9,
        color: '#aabbcc',
        icon: '🧹',
        recurrence: 'custom',
        days: [0, 1, 2, 3, 4, 5, 6],
      };
      await kid('/chores/edit', edit, 403);
      await other('/chores/edit', edit, 404);
      await parent('/chores/edit', { ...edit, days: [] }, 400);
      await parent('/chores/edit', edit);
      const editedRule = (await parent('/dashboard')).choreLibrary.find(
        (x) => x.id === allAfter.choreId,
      );
      assert.equal(editedRule.name, edit.name);
      assert.equal(editedRule.points, 9);
      assert.equal(editedRule.recurrence, 'custom');
      assert.deepEqual(editedRule.days, [0, 1, 2, 3, 4, 5, 6]);
      for (const account of [kid, kid2]) {
        const row = (await account('/dashboard')).chores.find(
          (x) => x.chore_id === allAfter.choreId,
        );
        assert.equal(row.name, edit.name);
        assert.equal(row.points, 9);
        assert.ok(allAfter.assignmentIds.includes(row.id));
      }
      await parent('/chores/archive', { id: allAfter.choreId });
      await parent(
        '/items',
        { kind: 'chore', childId: ch.id, name: 'Blocked upload', points: 100, image },
        400,
      );
      const parentTask = await parent(
        '/items',
        { kind: 'chore', childId: child2.id, name: 'Parent-completed chore', points: 7 },
        201,
      );
      await other('/complete', { id: parentTask.id, childId: child2.id }, 404);
      await kid('/complete', { id: parentTask.id, childId: child2.id }, 403);
      await parent('/complete', { id: parentTask.id, childId: ch.id }, 404);
      await parent('/complete', { id: parentTask.id, childId: child2.id });
      await parent('/complete', { id: parentTask.id, childId: child2.id });
      assert.equal((await kid2('/dashboard')).balance, 7);
      const summary = (await parent('/dashboard?child=' + ch.id)).familyBalances.find(
        (x) => x.child_id === child2.id,
      );
      assert.equal(summary.balance, 7);
      assert.equal(summary.today, 7);
      assert.equal(summary.lifetime, 7);
      assert.equal(
        (await kid2('/dashboard')).chores.find((x) => x.id === parentTask.id).status,
        'approved',
      );
      await parent('/chores/edit', {
        id: parentTask.choreId,
        name: 'Renamed completed chore',
        points: 99,
        color: '#aabbcc',
        icon: '🧹',
        recurrence: 'daily',
      });
      const editedDone = await kid2('/dashboard');
      assert.equal(editedDone.balance, 7);
      assert.equal(editedDone.chores.find((x) => x.id === parentTask.id).status, 'approved');
      assert.equal(
        editedDone.chores.find((x) => x.id === parentTask.id).name,
        'Renamed completed chore',
      );

      const pendingTask = await parent(
        '/items',
        { kind: 'chore', childId: child2.id, name: 'Parent confirms pending chore', points: 3 },
        201,
      );
      await kid2('/complete', { id: pendingTask.id });
      assert.equal((await kid2('/dashboard')).balance, 7);
      await parent('/complete', { id: pendingTask.id, childId: child2.id });
      await parent('/complete', { id: pendingTask.id, childId: child2.id });
      assert.equal((await kid2('/dashboard')).balance, 10);
      await parent('/items/archive', { kind: 'chore', id: parentTask.id, childId: child2.id });
      await parent('/items/archive', { kind: 'chore', id: pendingTask.id, childId: child2.id });
      const shared = await parent(
        '/items',
        { kind: 'chore', scope: 'shared', name: 'Shared chore', points: 5 },
        201,
      );
      assert.equal(shared.assignmentIds.length, 2);
      const shared1 = (await kid('/dashboard')).chores.find((x) => x.chore_id === shared.choreId);
      const shared2 = (await kid2('/dashboard')).chores.find((x) => x.chore_id === shared.choreId);
      assert.ok(shared1.shared && shared2.shared);
      assert.notEqual(shared1.id, shared2.id);
      const claims = await Promise.allSettled([
        kid('/complete', { id: shared1.id }),
        kid2('/complete', { id: shared2.id }),
      ]);
      assert.equal(claims.filter((x) => x.status === 'fulfilled').length, 1);
      const owner = claims[0].status === 'fulfilled' ? kid : kid2;
      const submitted = (await owner('/dashboard')).pending.find((x) => x.name === 'Shared chore');
      assert.ok(submitted);
      assert.equal(
        (await kid('/dashboard')).chores.find((x) => x.id === shared1.id).status,
        'pending',
      );
      assert.equal(
        (await kid2('/dashboard')).chores.find((x) => x.id === shared2.id).status,
        'pending',
      );
      await parent('/review', { id: submitted.id, approve: false });
      await kid2('/complete', { id: shared2.id });
      await parent('/complete', { id: shared2.id, childId: child2.id });
      await kid('/complete', { id: shared1.id }, 409);
      assert.equal((await kid('/dashboard')).balance, 0);
      assert.equal((await kid2('/dashboard')).balance, 15);
      const completedShared = (await kid('/dashboard')).chores.find((x) => x.id === shared1.id);
      assert.equal(completedShared.status, 'approved');
      assert.equal(completedShared.completed_by_child_id, child2.id);
      await kid('/complete/undo', { completionId: completedShared.completion_id }, 404);
      await other('/complete/undo', { completionId: completedShared.completion_id }, 404);
      await parent('/complete/undo', { completionId: completedShared.completion_id });
      await parent('/complete/undo', { completionId: completedShared.completion_id });
      assert.equal((await kid2('/dashboard')).balance, 10);
      assert.ok(
        !['pending', 'approved'].includes(
          (await kid('/dashboard')).chores.find((x) => x.id === shared1.id).status,
        ),
      );
      await kid('/complete', { id: shared1.id });
      const sharedPending = (await kid('/dashboard')).chores.find((x) => x.id === shared1.id);
      await kid('/complete/undo', { completionId: sharedPending.completion_id });
      assert.equal((await kid('/dashboard')).balance, 0);
      await kid2('/complete', { id: shared2.id });
      await parent('/complete', { id: shared2.id, childId: child2.id });
      assert.equal((await kid2('/dashboard')).balance, 15);
      assert.equal((await kid2('/dashboard')).lifetime, 15);
      await parent('/chores/archive', { id: shared.choreId });
      const task = await parent(
        '/items',
        {
          kind: 'chore',
          childId: ch.id,
          name: 'Test chore',
          points: 100,
          icon: '⭐',
          color: '#b6ffcc',
        },
        201,
      );
      const multiReward = await parent(
        '/items',
        {
          kind: 'goal',
          childIds: [ch.id, child2.id, ch.id],
          name: 'Both children reward',
          points: 5,
        },
        201,
      );
      assert.equal(multiReward.goalIds.length, 2);
      const reward1 = (await kid('/dashboard')).goals.find(
        (x) => x.name === 'Both children reward',
      );
      const reward2 = (await kid2('/dashboard')).goals.find(
        (x) => x.name === 'Both children reward',
      );
      assert.ok(reward1 && reward2);
      assert.notEqual(reward1.id, reward2.id);
      const allRewards = (await parent('/dashboard?child=' + child2.id)).familyGoals;
      assert.ok(allRewards.some((x) => x.id === reward1.id && x.child_id === ch.id));
      assert.ok(allRewards.some((x) => x.id === reward2.id && x.child_id === child2.id));
      assert.equal((await kid('/dashboard')).familyGoals, undefined);
      assert.equal((await other('/dashboard')).familyGoals.length, 0);
      await other(
        '/items',
        { kind: 'goal', childIds: [ch.id, child2.id], name: 'Forbidden', points: 5 },
        404,
      );
      await parent('/items', { kind: 'goal', childIds: [], name: 'Nobody', points: 5 }, 400);
      await kid('/redeem', { id: reward2.id, requestKey: randomUUID() }, 404);
      // Saving for: a child picks only their own reward.
      assert.equal((await kid('/dashboard')).child.saving_for_goal_id, null);
      await parent('/saving-for', { id: reward1.id }, 403);
      await kid('/saving-for', { id: reward2.id }, 404);
      await kid('/saving-for', { id: reward1.id });
      assert.equal((await kid('/dashboard')).child.saving_for_goal_id, reward1.id);
      assert.equal((await kid2('/dashboard')).child.saving_for_goal_id, null);
      const rewardEdit = {
        id: reward1.id,
        name: 'Edited reward',
        points: 7,
        icon: '🎁',
        color: '#abcdef',
        repeatable: true,
      };
      await kid('/rewards/edit', rewardEdit, 403);
      await other('/rewards/edit', rewardEdit, 404);
      await parent('/rewards/edit', { ...rewardEdit, points: 0 }, 400);
      await parent('/rewards/edit', rewardEdit);
      const edited = (await kid('/dashboard')).goals.find((x) => x.id === reward1.id);
      assert.deepEqual(
        [edited.name, edited.points, edited.color, edited.repeatable],
        ['Edited reward', 7, '#abcdef', true],
      );
      assert.equal(
        (await kid2('/dashboard')).goals.find((x) => x.id === reward2.id).name,
        'Both children reward',
      );
      await parent('/items/archive', { kind: 'goal', id: reward1.id, childId: ch.id });
      assert.ok((await kid2('/dashboard')).goals.some((x) => x.id === reward2.id));
      await parent('/items/archive', { kind: 'goal', id: reward2.id, childId: child2.id });
      const goal = await parent(
        '/items',
        { kind: 'goal', childId: ch.id, name: 'Test reward', points: 60, icon: '🎁' },
        201,
      );
      let d = await kid('/dashboard');
      assert.equal(d.chores[0].id, task.id);
      assert.equal(d.goals[0].id, goal.id);
      assert.equal(d.chores[0].media_id, null);
      assert.equal(d.chores[0].icon, '⭐');
      await kid2('/complete', { id: task.id }, 404);
      await kid('/complete', { id: task.id });
      await kid('/complete', { id: task.id });
      d = await kid('/dashboard');
      assert.equal(d.pending.length, 1);
      assert.equal(d.balance, 0);
      const completion = d.pending[0].id;
      await kid('/review', { id: completion, approve: true }, 403);
      await other('/review', { id: completion, approve: true }, 409);
      await parent('/review', { id: completion, approve: true });
      await parent('/review', { id: completion, approve: true }, 409);
      d = await kid('/dashboard');
      assert.equal(d.balance, 100);
      assert.equal(d.lifetime, 100);
      const doneTask = d.chores.find((x) => x.id === task.id);
      await kid('/complete/undo', { completionId: doneTask.completion_id });
      d = await kid('/dashboard');
      assert.equal(d.balance, 0);
      assert.equal(d.lifetime, 0);
      assert.equal(d.today, 0);
      assert.equal(d.chores[0].status, 'undone');
      await parent('/complete', { id: task.id, childId: ch.id });
      d = await kid('/dashboard');
      assert.equal(d.balance, 100);
      assert.equal(d.lifetime, 100);
      assert.equal(d.today, 100);
      await parent('/items/archive', { kind: 'chore', id: task.id, childId: ch.id });
      d = await kid('/dashboard');
      assert.equal(d.chores.length, 0);
      assert.equal(d.balance, 100);
      const key = randomUUID();
      await kid('/redeem', { id: goal.id, requestKey: key });
      await kid('/redeem', { id: goal.id, requestKey: key });
      d = await kid('/dashboard');
      assert.equal(d.balance, 40);
      assert.equal(d.redemptions.length, 1);
      const familyReward = (
        await parent('/dashboard?child=' + child2.id)
      ).familyApprovals.rewards.find((x) => x.id === d.redemptions[0].id);
      assert.equal(familyReward.child_id, ch.id);
      assert.equal(familyReward.status, 'pending');
      const history = (await parent('/dashboard?child=' + child2.id)).familyRedemptions;
      assert.ok(history.some((x) => x.id === d.redemptions[0].id && x.child_id === ch.id));
      assert.equal((await other('/dashboard')).familyRedemptions.length, 0);
      assert.equal((await kid('/dashboard')).familyRedemptions, undefined);
      assert.equal((await other('/dashboard')).familyApprovals.rewards.length, 0);
      assert.equal((await kid('/dashboard')).familyApprovals, undefined);
      await kid('/complete/undo', { completionId: doneTask.completion_id }, 409);
      await parent('/redemptions/review', { id: d.redemptions[0].id, action: 'reject' });
      d = await kid('/dashboard');
      assert.equal(d.balance, 100);
      await kid('/redeem', { id: goal.id, requestKey: randomUUID() });
      d = await kid('/dashboard');
      const redemption = d.redemptions.find((x) => x.status === 'pending');
      await parent('/redemptions/review', { id: redemption.id, action: 'approve' });
      await parent('/redemptions/review', { id: redemption.id, action: 'fulfill' });
      d = await kid('/dashboard');
      assert.equal(d.balance, 40);
      assert.equal(d.goals.length, 0);
      assert.equal(d.lifetime, 100);
      await kid('/profile', { theme: 'ocean', emoji: '🐸', image }, 400);
      await kid('/profile', { theme: 'ocean', emoji: '🐸' });
      assert.equal((await kid('/session')).user.button_volume, 50);
      await parent('/button-volume', { childId: ch.id, volume: 25 });
      assert.equal((await kid('/session')).user.button_volume, 25);
      await kid('/button-volume', { volume: 0 });
      assert.equal((await kid('/dashboard')).user.button_volume, 0);
      await kid('/button-volume', { volume: 101 }, 400);
      assert.equal((await kid('/dashboard')).family.completion_sound, 'level-up');
      await kid('/completion-sound', { sound: 'ta-da' }, 403);
      await parent('/completion-sound', { sound: 'airhorn' }, 400);
      await parent('/completion-sound', { sound: 'woo-hoo' });
      assert.equal((await kid('/dashboard')).family.completion_sound, 'woo-hoo');
      await other('/button-volume', { childId: ch.id, volume: 50 }, 404);
      await kid('/button-volume', { childId: child2.id, volume: 50 }, 403);
      await parent('/button-volume', { volume: 75 });
      assert.equal((await parent('/session')).user.button_volume, 75);
      await kid('/button-volume', { allChildren: true, volume: 30 }, 403);
      await parent('/button-volume', { allChildren: true, childId: ch.id, volume: 30 }, 400);
      await parent('/button-volume', { allChildren: true, volume: 30 });
      assert.equal((await kid('/session')).user.button_volume, 30);
      assert.equal((await kid2('/session')).user.button_volume, 30);
      assert.equal((await parent('/session')).user.button_volume, 75);
      await kid('/voice-settings', { allChildren: true, voice: '', rate: 1, pitch: 1 }, 403);
      await parent('/voice-settings', {
        allChildren: true,
        voice: 'Bulk test voice',
        rate: 1,
        pitch: 1,
      });
      assert.equal((await kid('/session')).user.speech_voice, 'Bulk test voice');
      assert.equal((await kid2('/session')).user.speech_voice, 'Bulk test voice');
      await kid('/settings', { allChildren: true, requireChoreApproval: false }, 403);
      await parent('/settings', {
        allChildren: true,
        requireChoreApproval: false,
        requireRedemptionApproval: false,
      });
      assert.ok(
        (await parent('/dashboard')).children.every(
          (c) => !c.require_chore_approval && !c.require_redemption_approval,
        ),
      );
      await parent('/voice-settings', {
        childId: ch.id,
        voice: 'Natural test voice',
        rate: 0.95,
        pitch: 1.1,
      });
      await other('/voice-settings', { childId: ch.id, voice: '', rate: 1, pitch: 1 }, 404);
      await kid('/voice-settings', { childId: child2.id, voice: '', rate: 1, pitch: 1 }, 403);
      await kid('/voice-settings', { voice: '', rate: 2, pitch: 1 }, 400);
      assert.equal((await kid('/session')).user.speech_voice, 'Natural test voice');
      assert.ok(Math.abs((await kid('/session')).user.speech_rate - 0.95) < 0.001);
      assert.equal(
        (await parent('/dashboard?child=' + ch.id)).child.speech_voice,
        'Natural test voice',
      );
      await kid('/voice-settings', { voice: 'Other test voice', rate: 1, pitch: 1 });
      assert.equal((await kid('/session')).user.speech_voice, 'Other test voice');
      const profile = (await kid('/session')).user;
      assert.equal(profile.theme, 'ocean');
      assert.equal(profile.emoji, '🐸');
      assert.equal(profile.avatar_media_id, null);
      await parent('/children/reset', { childId: ch.id, pictures: replacement });
      await kid('/dashboard', undefined, 401);
      await kid('/login', { role: 'child', login: ch.login, pictures: seq }, 401);
      await kid('/login', { role: 'child', login: ch.login, pictures: replacement });
      assert.deepEqual(
        (await parent('/children/reveal-picture', { childId: ch.id, parentPassword: password }))
          .pictures,
        replacement,
      );
      assert.equal((await kid('/dashboard')).user.theme, 'ocean');
      await secondParent('/login', { role: 'parent', login: parentEmail, password });
      await parent('/password', { currentPassword: password, newPassword: password + '-new' });
      await secondParent('/dashboard', undefined, 401);
      assert.equal((await parent('/session')).user.role, 'parent');
      await kid('/logout', {});
      assert.equal((await kid('/session')).user, null);
      const recovery = client();
      const unknown = await recovery('/forgot-password', {
        email: 'missing-' + randomUUID() + '@example.test',
      });
      assert.equal(delivered.length, 0);
      const requested = await recovery('/forgot-password', { email: parentEmail });
      assert.deepEqual(requested, unknown);
      assert.equal(delivered.length, 1);
      assert.equal(delivered[0].to, parentEmail);
      const first = new URL(delivered[0].link);
      assert.equal(first.origin, 'https://pip.example.test');
      const resetToken = new URLSearchParams(first.hash.slice(1)).get('reset');
      assert.match(resetToken, /^[a-f0-9]{64}$/);
      await recovery(
        '/reset-password',
        { token: '0'.repeat(64), password: password + '-reset' },
        400,
      );
      await recovery('/forgot-password', { email: parentEmail });
      const secondToken = new URLSearchParams(new URL(delivered[1].link).hash.slice(1)).get(
        'reset',
      );
      await secondParent('/login', {
        role: 'parent',
        login: parentEmail,
        password: password + '-new',
      });
      await recovery('/reset-password', { token: resetToken, password: password + '-reset' });
      await recovery('/reset-password', { token: resetToken, password: password + '-again' }, 400);
      await recovery('/reset-password', { token: secondToken, password: password + '-again' }, 400);
      await parent('/dashboard', undefined, 401);
      await secondParent('/dashboard', undefined, 401);
      await secondParent(
        '/login',
        { role: 'parent', login: parentEmail, password: password + '-new' },
        401,
      );
      await secondParent('/login', {
        role: 'parent',
        login: parentEmail,
        password: password + '-reset',
      });
      assert.equal((await secondParent('/dashboard?child=' + ch.id)).balance, 40);
      await recovery('/forgot-password', { email: parentEmail });
      const thirdToken = new URLSearchParams(new URL(delivered[2].link).hash.slice(1)).get('reset');
      await secondParent('/password', {
        currentPassword: password + '-reset',
        newPassword: password + '-final',
      });
      await recovery('/reset-password', { token: thirdToken, password: password + '-again' }, 400);
      const adjustKey = randomUUID();
      await secondParent('/balance', {
        childId: ch.id,
        amount: 20,
        note: 'Extra help',
        bonus: true,
        requestKey: adjustKey,
      });
      await secondParent('/balance', {
        childId: ch.id,
        amount: 20,
        note: 'Extra help',
        bonus: true,
        requestKey: adjustKey,
      });
      await secondParent('/balance', {
        childId: child2.id,
        amount: 5,
        note: 'Other child bonus',
        requestKey: randomUUID(),
      });
      await secondParent('/balance', {
        childId: ch.id,
        amount: -3,
        note: 'Manual deduction',
        requestKey: randomUUID(),
      });
      await kid('/login', { role: 'child', login: ch.login, pictures: replacement });
      const updates = (await kid('/dashboard')).adjustmentHistory;
      assert.equal(updates.entries.length, 1);
      assert.equal(updates.entries[0].note, 'Manual deduction');
      assert.ok(updates.nextCursor);
      const previous = await kid('/balance/history?before=' + updates.nextCursor);
      assert.equal(previous.entries.length, 1);
      assert.equal(previous.entries[0].kind, 'bonus');
      assert.equal(previous.entries[0].amount, 20);
      const allChanges = await secondParent('/balance/history');
      assert.equal(allChanges.entries.length, 3);
      const filtered = await secondParent('/balance/history?child=' + child2.id);
      assert.equal(filtered.entries.length, 1);
      assert.equal(filtered.entries[0].note, 'Other child bonus');
      assert.equal((await kid('/balance/history')).entries.length, 2);
      await kid('/balance/history?child=' + child2.id, undefined, 403);
      await other('/balance/history?child=' + ch.id, undefined, 404);
      assert.equal((await other('/balance/history')).entries.length, 0);
      const preview = await secondParent('/dashboard?previewChild=' + ch.id);
      assert.equal(preview.adjustmentHistory.entries[0].id, updates.entries[0].id);
      assert.equal(
        (await secondParent('/balance/history?previewChild=' + ch.id)).entries.length,
        2,
      );

      // Repeatable rewards keep a separate ledger entry per purchase and block duplicate outstanding requests.
      await secondParent('/settings', { childId: ch.id, requireRedemptionApproval: true });
      const repeatReward = await secondParent(
        '/items',
        {
          kind: 'goal',
          childId: ch.id,
          name: 'Repeatable candy',
          icon: '🍬',
          points: 2,
          repeatable: true,
        },
        201,
      );
      const beforeRepeat = (await kid('/dashboard')).balance;
      assert.equal(
        (await kid('/dashboard')).goals.find((x) => x.id === repeatReward.id).repeatable,
        true,
      );
      const repeatKey = randomUUID();
      await kid('/redeem', { id: repeatReward.id, requestKey: repeatKey });
      await kid('/redeem', { id: repeatReward.id, requestKey: repeatKey });
      await kid('/redeem', { id: repeatReward.id, requestKey: randomUUID() }, 409);
      let repeatDash = await kid('/dashboard');
      assert.equal(repeatDash.balance, beforeRepeat - 2);
      assert.equal(repeatDash.goals.find((x) => x.id === repeatReward.id).reward_pending, true);
      let repeatEntry = repeatDash.redemptions.find((x) => x.name === 'Repeatable candy');
      assert.equal(repeatEntry.icon, '🍬');
      assert.ok(repeatEntry.created_at);
      await secondParent('/redemptions/review', { id: repeatEntry.id, action: 'approve' });
      await kid('/redeem', { id: repeatReward.id, requestKey: randomUUID() }, 409);
      await secondParent('/redemptions/review', { id: repeatEntry.id, action: 'fulfill' });
      assert.equal(
        (await kid('/dashboard')).goals.find((x) => x.id === repeatReward.id).reward_pending,
        false,
      );
      await kid('/redeem', { id: repeatReward.id, requestKey: randomUUID() });
      repeatDash = await kid('/dashboard');
      assert.equal(repeatDash.balance, beforeRepeat - 4);
      assert.equal(repeatDash.redemptions.filter((x) => x.name === 'Repeatable candy').length, 2);
      repeatEntry = repeatDash.redemptions.find(
        (x) => x.name === 'Repeatable candy' && x.status === 'pending',
      );
      await secondParent('/redemptions/review', { id: repeatEntry.id, action: 'reject' });
      assert.equal((await kid('/dashboard')).balance, beforeRepeat - 2);
      await secondParent('/settings', { childId: ch.id, requireRedemptionApproval: false });
      await kid('/redeem', { id: repeatReward.id, requestKey: randomUUID() });
      repeatDash = await kid('/dashboard');
      assert.equal(repeatDash.balance, beforeRepeat - 4);
      assert.equal(repeatDash.goals.find((x) => x.id === repeatReward.id).repeatable, true);
      repeatEntry = repeatDash.redemptions.find(
        (x) => x.name === 'Repeatable candy' && x.status === 'approved',
      );
      await secondParent('/redemptions/review', { id: repeatEntry.id, action: 'fulfill' });
      assert.equal(
        (await kid('/dashboard')).goals.find((x) => x.id === repeatReward.id).reward_pending,
        false,
      );

      // Optional bonuses always require approval, use independent assignments, and keep regular chore rules distinct.
      const bonus = await secondParent(
        '/items',
        { kind: 'chore', scope: 'all', name: 'Extra help', points: 3, bonusMode: 'manual' },
        201,
      );
      const bonus1 = (await kid('/dashboard')).chores.find((x) => x.chore_id === bonus.choreId),
        bonus2 = (await kid2('/dashboard')).chores.find((x) => x.chore_id === bonus.choreId);
      assert.equal(bonus1.bonus_mode, 'manual');
      assert.equal(bonus2.bonus_mode, 'manual');
      assert.notEqual(bonus1.id, bonus2.id);
      const bonusBalance = (await kid('/dashboard')).balance;
      await kid('/complete', { id: bonus1.id });
      await kid('/complete', { id: bonus1.id });
      let bonusDash = await kid('/dashboard');
      assert.equal(bonusDash.balance, bonusBalance);
      assert.equal(bonusDash.chores.find((x) => x.id === bonus1.id).status, 'pending');
      await secondParent('/review', {
        id: bonusDash.chores.find((x) => x.id === bonus1.id).completion_id,
        approve: true,
      });
      assert.equal((await kid('/dashboard')).balance, bonusBalance + 3);
      assert.notEqual(
        (await kid2('/dashboard')).chores.find((x) => x.id === bonus2.id).status,
        'approved',
      );
      const editBonus = {
        id: bonus.choreId,
        name: 'Extra help edited',
        icon: '✨',
        color: '#b6ffcc',
        points: 4,
        recurrence: 'daily',
        bonusMode: 'daily',
      };
      await kid('/chores/edit', editBonus, 403);
      await other('/chores/edit', editBonus, 404);
      await secondParent('/chores/edit', editBonus);
      const editedBonus = (await kid('/dashboard')).chores.find((x) => x.id === bonus1.id);
      assert.equal(editedBonus.name, 'Extra help edited');
      assert.equal(editedBonus.points, 4);
      assert.equal(editedBonus.bonus_mode, 'daily');
      assert.equal((await kid('/dashboard')).balance, bonusBalance + 3);
      await secondParent('/chores/archive', { id: bonus.choreId });

      // A manual bonus repeats up to its daily limit; every repeat is approved and paid on its own.
      const repeatable = {
        kind: 'chore',
        scope: 'all',
        name: 'Pick up trash',
        points: 2,
        bonusMode: 'manual',
      };
      for (const dailyLimit of [0, 6, 2.5, '3'])
        await secondParent('/items', { ...repeatable, dailyLimit }, 400);
      const trash = await secondParent('/items', { ...repeatable, dailyLimit: 3 }, 201);
      const trashCard = async (who = kid) =>
        (await who('/dashboard')).chores.find((x) => x.chore_id === trash.choreId);
      const trashWaiting = async () =>
        (await secondParent('/dashboard?child=' + ch.id)).pending.filter(
          (x) => x.name === 'Pick up trash',
        );
      const trashId = (await trashCard()).id;
      const trashBalance = (await kid('/dashboard')).balance;
      const trashEarned = async () => (await kid('/dashboard')).balance - trashBalance;
      await kid('/complete', { id: trashId, timesDone: 0 });
      await kid('/complete', { id: trashId, timesDone: 0 });
      let card = await trashCard();
      assert.deepEqual([card.times_done, card.daily_limit, card.status], [1, 3, null]);
      await kid('/complete', { id: trashId, timesDone: 1 });
      await Promise.all([
        kid('/complete', { id: trashId, timesDone: 2 }),
        kid('/complete', { id: trashId, timesDone: 2 }),
      ]);
      await kid('/complete', { id: trashId, timesDone: 3 });
      await kid('/complete', { id: trashId });
      card = await trashCard();
      assert.deepEqual([card.times_done, card.status], [3, 'pending']);
      assert.equal((await trashCard(kid2)).times_done, 0);
      let waiting = await trashWaiting();
      assert.equal(waiting.length, 3);
      await secondParent('/review', { id: waiting[0].id, approve: true });
      await secondParent('/review', { id: waiting[1].id, approve: false });
      card = await trashCard();
      assert.deepEqual([card.times_done, card.status], [2, 'rejected']);
      assert.equal(await trashEarned(), 2);
      await kid('/complete', { id: trashId, timesDone: 2 });
      waiting = await trashWaiting();
      assert.equal(waiting.length, 2);
      for (const row of waiting) await secondParent('/review', { id: row.id, approve: true });
      card = await trashCard();
      assert.deepEqual([card.times_done, card.status], [3, 'approved']);
      assert.equal(await trashEarned(), 6);
      await kid('/complete/undo', { completionId: card.completion_id });
      card = await trashCard();
      assert.deepEqual([card.times_done, card.status], [2, 'undone']);
      assert.equal(await trashEarned(), 4);
      await kid('/complete', { id: trashId, timesDone: 2 });
      // A parent tapping Done approves the waiting repeat instead of adding another one.
      await secondParent('/complete', { id: trashId, childId: ch.id, timesDone: 3 });
      card = await trashCard();
      assert.deepEqual([card.times_done, card.status], [3, 'approved']);
      assert.equal(await trashEarned(), 6);
      // Editing without a limit keeps it, and lowering it never removes earned repeats.
      const editTrash = {
        id: trash.choreId,
        name: 'Pick up trash',
        icon: '✨',
        color: '#b6ffcc',
        points: 2,
        recurrence: 'daily',
        bonusMode: 'manual',
      };
      await secondParent('/chores/edit', editTrash);
      assert.equal((await trashCard()).daily_limit, 3);
      await secondParent('/chores/edit', { ...editTrash, dailyLimit: 1 });
      await kid('/complete', { id: trashId });
      card = await trashCard();
      assert.deepEqual([card.times_done, card.daily_limit, card.status], [3, 1, 'approved']);
      assert.equal(await trashEarned(), 6);
      await secondParent('/chores/edit', { ...editTrash, bonusMode: 'daily', dailyLimit: 5 });
      assert.equal((await trashCard()).daily_limit, 1);
      await secondParent('/chores/archive', { id: trash.choreId });
      const required = await secondParent(
        '/items',
        { kind: 'chore', childId: ch.id, name: 'Required for bonus', points: 1 },
        201,
      );
      const dailyBonus = await secondParent(
        '/items',
        { kind: 'chore', childId: ch.id, name: 'All chores bonus', points: 2, bonusMode: 'daily' },
        201,
      );
      assert.equal(
        (await kid('/dashboard')).chores.find((x) => x.id === dailyBonus.id).bonus_ready,
        false,
      );
      await kid('/complete', { id: dailyBonus.id }, 409);
      // Complete every currently scheduled regular chore for this child, then claim.
      for (const item of (await kid('/dashboard')).chores.filter(
        (x) => x.bonus_mode === 'none' && !['approved'].includes(x.status),
      )) {
        await secondParent('/complete', { id: item.id, childId: ch.id });
      }
      assert.equal(
        (await kid('/dashboard')).chores.find((x) => x.id === dailyBonus.id).bonus_ready,
        true,
      );
      await kid('/complete', { id: dailyBonus.id });
      bonusDash = await kid('/dashboard');
      assert.equal(bonusDash.chores.find((x) => x.id === dailyBonus.id).status, 'pending');
      await secondParent('/review', {
        id: bonusDash.chores.find((x) => x.id === dailyBonus.id).completion_id,
        approve: true,
      });
      assert.equal((await kid('/dashboard')).balance, bonusDash.balance + 2);
      await secondParent('/chores/archive', { id: dailyBonus.choreId });
      await secondParent('/chores/archive', { id: required.choreId });

      // Deleting an account is parent-only, family-scoped, and preserves financial history.
      await kid('/children/delete', { childId: child2.id }, 403);
      await other('/children/delete', { childId: child2.id }, 404);
      await secondParent('/settings', {
        childId: child2.id,
        requireChoreApproval: true,
        requireRedemptionApproval: true,
      });
      const removableShared = await secondParent(
        '/items',
        { kind: 'chore', scope: 'shared', name: 'Pending shared claim before deletion', points: 1 },
        201,
      );
      const child2Shared = (await kid2('/dashboard')).chores.find(
        (x) => x.chore_id === removableShared.choreId,
      );
      await kid2('/complete', { id: child2Shared.id });
      const removableReward = await secondParent(
        '/items',
        { kind: 'goal', childId: child2.id, name: 'Pending reward before deletion', points: 1 },
        201,
      );
      await kid2('/redeem', { id: removableReward.id, requestKey: randomUUID() });
      const beforeDelete = await secondParent('/dashboard');
      assert.ok(beforeDelete.familyApprovals.chores.some((x) => x.child_id === child2.id));
      assert.ok(beforeDelete.familyApprovals.rewards.some((x) => x.child_id === child2.id));
      const survivingBalance = (await kid('/dashboard')).balance;
      await secondParent('/children/delete', { childId: child2.id });
      await secondParent('/children/delete', { childId: child2.id }, 404);
      await kid2('/dashboard', undefined, 401);
      assert.equal((await kid2('/session')).user, null);
      await kid2('/login', { role: 'child', login: child2.login, pictures: replacement }, 401);
      await secondParent('/dashboard?child=' + child2.id, undefined, 404);
      const afterDelete = await secondParent('/dashboard');
      assert.deepEqual(
        afterDelete.children.map((c) => c.id),
        [ch.id],
      );
      assert.ok(!afterDelete.familyAssignments.some((x) => x.child_id === child2.id));
      assert.ok(!afterDelete.familyGoals.some((x) => x.child_id === child2.id));
      assert.ok(!afterDelete.familyApprovals.chores.some((x) => x.child_id === child2.id));
      assert.ok(!afterDelete.familyApprovals.rewards.some((x) => x.child_id === child2.id));
      assert.equal(
        (await secondParent('/balance/history?child=' + child2.id)).entries[0].note,
        'Other child bonus',
      );
      assert.ok(
        !(await secondParent('/balance/history')).entries.some((x) => x.child_id === child2.id),
      );
      const surviving = await kid('/dashboard');
      assert.equal(surviving.balance, survivingBalance);
      const reopened = surviving.chores.find((x) => x.chore_id === removableShared.choreId);
      assert.ok(!['pending', 'approved'].includes(reopened.status));
      await kid('/complete', { id: reopened.id });
      // A second parent: same family, own sign-in, removable by the first parent only.
      const coParent = client(),
        coEmail = randomUUID() + '@example.test',
        coPassword = 'co-parent-test-only-12345',
        mine = password + '-final',
        invite = { name: 'Co parent', email: coEmail, password: coPassword };
      await kid('/parents', undefined, 403);
      await kid('/parents', { ...invite, currentPassword: mine }, 403);
      await secondParent('/parents', { ...invite, currentPassword: 'wrong-password-12345' }, 400);
      const added = await secondParent('/parents', { ...invite, currentPassword: mine }, 201);
      await secondParent('/parents', { ...invite, currentPassword: mine }, 409);
      await coParent('/login', { role: 'parent', login: coEmail, password: coPassword });
      assert.deepEqual(
        (await coParent('/dashboard')).children.map((c) => c.id),
        [ch.id],
      );
      const family = (await coParent('/parents')).parents;
      assert.deepEqual(
        family.map((p) => [p.you, p.removable]),
        [
          [false, false],
          [true, false],
        ],
      );
      await coParent('/parents/delete', { parentId: family[0].id, currentPassword: coPassword }, 403);
      await coParent('/parents/delete', { parentId: added.id, currentPassword: coPassword }, 400);
      await other('/parents/delete', { parentId: added.id, currentPassword: password }, 404);
      await secondParent('/parents/delete', { parentId: added.id, currentPassword: mine });
      await coParent('/dashboard', undefined, 401);
      await coParent('/login', { role: 'parent', login: coEmail, password: coPassword }, 401);
      assert.equal((await secondParent('/parents')).parents.length, 1);
      await secondParent('/parents', { ...invite, currentPassword: mine }, 201);
      await secondParent('/children/delete', { childId: ch.id });
      const empty = await secondParent('/dashboard');
      assert.equal(empty.child, null);
      assert.deepEqual(empty.children, []);
      assert.equal((await kid('/session')).user, null);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await api.locals.close();
    }
  },
);
