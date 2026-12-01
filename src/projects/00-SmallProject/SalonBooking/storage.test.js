// storage.test.js — localStorage persistence, with a fake store.
// Run: node --test src/projects/00-SmallProject/SalonBooking/storage.test.js
// No DOM: the functions take the storage object as an argument, so
// the tests pass a plain in-memory object with getItem/setItem.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBookings, saveBookings, STORAGE_KEY } from './storage.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return key in data ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = value;
    },
    _data: data,
  };
}

const booking = {
  id: 1,
  serviceId: 'haircut',
  date: '2026-12-02',
  time: '09:00',
  customerName: 'Norah',
  phone: '0412345678',
};

test('a saved booking loads back', () => {
  const storage = memoryStorage();
  assert.equal(saveBookings(storage, [booking]), true);
  assert.deepEqual(loadBookings(storage), [booking]);
});

test('an empty store loads as an empty list', () => {
  assert.deepEqual(loadBookings(memoryStorage()), []);
  assert.deepEqual(loadBookings(null), []);
});

test('corrupt JSON loads as empty and is left untouched', () => {
  const storage = memoryStorage({ [STORAGE_KEY]: '{not json' });
  assert.deepEqual(loadBookings(storage), []);
  // Loading never writes: the broken value is still there to inspect.
  assert.equal(storage._data[STORAGE_KEY], '{not json');
});

test('a non-array value loads as empty', () => {
  const storage = memoryStorage({ [STORAGE_KEY]: '{"id": 1}' });
  assert.deepEqual(loadBookings(storage), []);
});

test('entries without a numeric id are dropped', () => {
  const storage = memoryStorage({
    [STORAGE_KEY]: JSON.stringify([booking, { serviceId: 'haircut' }, 'junk', null]),
  });
  assert.deepEqual(loadBookings(storage), [booking]);
});

test('a failing save returns false instead of throwing', () => {
  const storage = {
    getItem() {
      return null;
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  assert.equal(saveBookings(storage, [booking]), false);
  assert.equal(saveBookings(null, [booking]), false);
});
