import assert from 'node:assert/strict'
import { mapError, mapGoogleError, STAFF_ONLY } from './src/lib/signInErrors.ts'
import { toStaffRole } from './src/lib/roles.ts'

const staffDenied = { message: 'not-staff' }

assert.equal(mapError(staffDenied), STAFF_ONLY)
assert.equal(mapError({ code: 'auth/invalid-credential', message: '' }), 'Incorrect email or password.')
assert.equal(mapError({ code: 'auth/wrong-password', message: '' }), 'Incorrect email or password.')
assert.equal(mapError({ code: 'auth/user-not-found', message: '' }), 'Incorrect email or password.')
assert.equal(mapError({ code: 'auth/invalid-email', message: '' }), 'Please enter a valid email address.')
assert.equal(mapError({ code: 'auth/user-disabled', message: '' }), 'This account has been disabled.')
assert.equal(
  mapError({ code: 'auth/too-many-requests', message: '' }),
  'Too many attempts. Please wait a moment and try again.',
)
assert.equal(
  mapError({ code: 'auth/network-request-failed', message: '' }),
  'Network error. Please check your connection and try again.',
)
assert.equal(mapError({ code: 'auth/popup-blocked', message: '' }), 'Something went wrong. Please try again.')

assert.deepEqual(mapGoogleError(staffDenied), { tone: 'error', text: STAFF_ONLY })
assert.deepEqual(mapGoogleError({ code: 'auth/admin-restricted-operation', message: '' }), {
  tone: 'error',
  text: STAFF_ONLY,
})
assert.deepEqual(mapGoogleError({ code: 'auth/popup-closed-by-user', message: '' }), {
  tone: 'info',
  text: 'Google sign-in was closed before it finished.',
})
assert.deepEqual(mapGoogleError({ code: 'auth/cancelled-popup-request', message: '' }), {
  tone: 'info',
  text: 'Google sign-in was closed before it finished.',
})
assert.deepEqual(mapGoogleError({ code: 'auth/popup-blocked', message: '' }), {
  tone: 'error',
  text: 'The Google sign-in popup was blocked. Allow popups for this site and try again.',
})

assert.equal(toStaffRole('admin'), 'admin')
assert.equal(toStaffRole('support'), 'support')
assert.equal(toStaffRole('driver'), null)
assert.equal(toStaffRole(undefined), null)
assert.equal(toStaffRole(null), null)

console.log('admin sign-in checks passed')
