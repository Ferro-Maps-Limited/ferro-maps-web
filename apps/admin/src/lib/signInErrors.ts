export type FirebaseErrorLike = { code?: string; message: string }

export const STAFF_ONLY =
  'This account does not have access to the admin console. Contact Brandon if you believe this is a mistake.'

export function mapError(err: FirebaseErrorLike): string {
  if (err.message === 'not-staff') {
    return STAFF_ONLY
  }
  switch (err.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.'
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/user-disabled':
      return 'This account has been disabled.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.'
    case 'auth/network-request-failed':
      return 'Network error. Please check your connection and try again.'
    default:
      return 'Something went wrong. Please try again.'
  }
}

export function mapGoogleError(err: FirebaseErrorLike): { tone: 'error' | 'info'; text: string } {
  if (err.message === 'not-staff' || err.code === 'auth/admin-restricted-operation') {
    return { tone: 'error', text: STAFF_ONLY }
  }
  switch (err.code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return { tone: 'info', text: 'Google sign-in was closed before it finished.' }
    case 'auth/popup-blocked':
      return {
        tone: 'error',
        text: 'The Google sign-in popup was blocked. Allow popups for this site and try again.',
      }
    case 'auth/unauthorized-domain':
      return { tone: 'error', text: 'Google sign-in is not available from this site.' }
    case 'auth/operation-not-allowed':
      return { tone: 'error', text: 'Google sign-in is not enabled for this app yet.' }
    case 'auth/account-exists-with-different-credential':
      return {
        tone: 'error',
        text: 'This email uses a password. Sign in with email and password instead.',
      }
    case 'auth/user-disabled':
      return { tone: 'error', text: 'This account has been disabled.' }
    case 'auth/too-many-requests':
      return { tone: 'error', text: 'Too many attempts. Please wait a moment and try again.' }
    case 'auth/network-request-failed':
      return { tone: 'error', text: 'Network error. Please check your connection and try again.' }
    default:
      return { tone: 'error', text: mapError(err) }
  }
}
