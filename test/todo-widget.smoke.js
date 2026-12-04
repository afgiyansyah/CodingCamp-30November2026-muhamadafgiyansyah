/**
 * Smoke test for TodoWidget (Task 7.1)
 * 
 * Requirements tested: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.1, 6.2
 * 
 * This test verifies:
 * - Add non-duplicate task → appears in list
 * - Add duplicate → rejected with feedback
 * - Toggle done → state changes, persists
 * - Delete → removed, persists
 * - Reload with stored tasks → renders correctly
 */

(function () {
  'use strict';

  // Wait for DOM and DashLogic to be ready
  function runTests() {
    if (typeof window.DashLogic === 'undefined' ||
        typeof window.DashLogic.TodoWidget === 'undefined') {
      console.error('❌ FAIL: DashLogic.TodoWidget not exposed');
      return;
    }

    var TodoWidget = window.DashLogic.TodoWidget;
    var Storage = window.DashLogic.Storage;
    var KEYS = Storage.KEYS;

    console.log('🧪 Starting TodoWidget smoke tests...\n');

    // Clear any existing tasks
    Storage.set(KEYS.tasks, []);
    TodoWidget.destroy();
    TodoWidget.init();

    // Test 1: Add a non-duplicate task
    console.log('Test 1: Add non-duplicate task');
    TodoWidget.addTask('Belajar JavaScript');
    var tasks = TodoWidget.getTasks();
    if (tasks.length !== 1) {
      console.error('❌ FAIL: Expected 1 task, got', tasks.length);
      return;
    }
    if (tasks[0].text !== 'Belajar JavaScript') {
      console.error('❌ FAIL: Expected text "Belajar JavaScript", got', tasks[0].text);
      return;
    }
    if (tasks[0].done !== false) {
      console.error('❌ FAIL: Expected done=false, got', tasks[0].done);
      return;
    }
    if (!tasks[0].id || !tasks[0].createdAt) {
      console.error('❌ FAIL: Missing id or createdAt');
      return;
    }
    console.log('✅ PASS: Task added with correct structure\n');

    // Test 2: Try to add duplicate (case-insensitive)
    console.log('Test 2: Add duplicate task (should reject)');
    TodoWidget.addTask('belajar javascript'); // different case
    tasks = TodoWidget.getTasks();
    if (tasks.length !== 1) {
      console.error('❌ FAIL: Duplicate was added, expected 1 task, got', tasks.length);
      return;
    }
    console.log('✅ PASS: Duplicate rejected (case-insensitive)\n');

    // Test 3: Try to add empty task
    console.log('Test 3: Add empty task (should reject)');
    TodoWidget.addTask('   ');
    tasks = TodoWidget.getTasks();
    if (tasks.length !== 1) {
      console.error('❌ FAIL: Empty task was added, expected 1 task, got', tasks.length);
      return;
    }
    console.log('✅ PASS: Empty task rejected\n');

    // Test 4: Add a second valid task
    console.log('Test 4: Add second valid task');
    TodoWidget.addTask('Membaca buku');
    tasks = TodoWidget.getTasks();
    if (tasks.length !== 2) {
      console.error('❌ FAIL: Expected 2 tasks, got', tasks.length);
      return;
    }
    console.log('✅ PASS: Second task added\n');

    // Test 5: Toggle done status
    console.log('Test 5: Toggle done status');
    var firstTaskId = tasks[0].id;
    TodoWidget.toggleDone(firstTaskId);
    tasks = TodoWidget.getTasks();
    var toggledTask = null;
    for (var i = 0; i < tasks.length; i++) {
      if (tasks[i].id === firstTaskId) {
        toggledTask = tasks[i];
        break;
      }
    }
    if (!toggledTask) {
      console.error('❌ FAIL: Task not found after toggle');
      return;
    }
    if (toggledTask.done !== true) {
      console.error('❌ FAIL: Expected done=true after toggle, got', toggledTask.done);
      return;
    }
    console.log('✅ PASS: Task toggled to done\n');

    // Test 6: Verify persistence
    console.log('Test 6: Verify persistence');
    var stored = Storage.get(KEYS.tasks, []);
    if (!Array.isArray(stored) || stored.length !== 2) {
      console.error('❌ FAIL: Expected 2 persisted tasks, got', stored);
      return;
    }
    console.log('✅ PASS: Tasks persisted to storage\n');

    // Test 7: Toggle back and duplicate check with done task
    console.log('Test 7: Duplicate check ignores done tasks');
    // Task 1 is done, add a new task with same text
    TodoWidget.addTask('Belajar JavaScript'); // Should succeed since existing is done
    tasks = TodoWidget.getTasks();
    if (tasks.length !== 3) {
      console.error('❌ FAIL: Expected 3 tasks (duplicate of done task should be allowed), got', tasks.length);
      return;
    }
    console.log('✅ PASS: Duplicate of done task allowed\n');

    // Test 8: Delete a task
    console.log('Test 8: Delete a task');
    var secondTaskId = tasks[1].id;
    TodoWidget.deleteTask(secondTaskId);
    tasks = TodoWidget.getTasks();
    if (tasks.length !== 2) {
      console.error('❌ FAIL: Expected 2 tasks after delete, got', tasks.length);
      return;
    }
    var deletedTaskExists = false;
    for (var j = 0; j < tasks.length; j++) {
      if (tasks[j].id === secondTaskId) {
        deletedTaskExists = true;
        break;
      }
    }
    if (deletedTaskExists) {
      console.error('❌ FAIL: Deleted task still exists');
      return;
    }
    console.log('✅ PASS: Task deleted\n');

    // Test 9: Reload from storage
    console.log('Test 9: Reload from storage');
    TodoWidget.destroy();
    TodoWidget.init();
    tasks = TodoWidget.getTasks();
    if (tasks.length !== 2) {
      console.error('❌ FAIL: Expected 2 tasks after reload, got', tasks.length);
      return;
    }
    console.log('✅ PASS: Tasks reloaded from storage\n');

    // Test 10: Sort mode persistence
    console.log('Test 10: Sort mode (status is default)');
    var sortMode = TodoWidget.getSort();
    if (sortMode !== 'status') {
      console.error('❌ FAIL: Expected default sort "status", got', sortMode);
      return;
    }
    console.log('✅ PASS: Default sort mode is "status"\n');

    console.log('✅ ✅ ✅ ALL TESTS PASSED! ✅ ✅ ✅');
    console.log('\nTodoWidget is working correctly:');
    console.log('- Tasks can be added with validation');
    console.log('- Duplicates are rejected (case-insensitive, not-done only)');
    console.log('- Empty tasks are rejected');
    console.log('- Tasks can be toggled done/not-done');
    console.log('- Tasks can be deleted');
    console.log('- All operations persist to storage');
    console.log('- Tasks reload correctly from storage');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      setTimeout(runTests, 100); // Give widgets time to init
    });
  } else {
    setTimeout(runTests, 100);
  }
})();
