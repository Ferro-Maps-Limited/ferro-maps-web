import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  getIdTokenResult,
} from 'firebase/auth'
import type { User } from 'firebase/auth'
import { auth } from '../lib/firebase'
import { toStaffRole, type StaffRole } from '../lib/roles'

type AuthContextType = {
  user: User | null
  role: StaffRole | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<StaffRole>
  signInWithGoogle: () => Promise<StaffRole>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [role, setRole] = useState<StaffRole | null>(null)
  const [loading, setLoading] = useState(true)
  // While a Google popup is in flight, ignore auth-state updates. The popup
  // signs the Firebase user in before we have read `role`, and applying that
  // early would treat a brand-new account as signed in.
  const holdAuthListener = useRef(false)

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (holdAuthListener.current) return
      if (firebaseUser) {
        const tokenResult = await getIdTokenResult(firebaseUser)
        if (holdAuthListener.current) {
          setLoading(false)
          return
        }
        setUser(firebaseUser)
        setRole(toStaffRole(tokenResult.claims.role))
      } else {
        setUser(null)
        setRole(null)
      }
      setLoading(false)
    })
    return unsubscribe
  }, [])

  async function requireStaffRole(signedInUser: User) {
    const tokenResult = await getIdTokenResult(signedInUser, true)
    const staffRole = toStaffRole(tokenResult.claims.role)
    if (!staffRole) {
      await firebaseSignOut(auth)
      throw new Error('not-staff')
    }
    return staffRole
  }

  async function signIn(email: string, password: string) {
    const credential = await signInWithEmailAndPassword(auth, email, password)
    return requireStaffRole(credential.user)
  }

  // Firebase Auth creates a user record for any Google account that finishes
  // the popup. This function does not. There is no profile write, and an
  // account without `role: admin` or `role: support` is signed out here.
  async function signInWithGoogle() {
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    holdAuthListener.current = true
    try {
      const credential = await signInWithPopup(auth, provider)
      try {
        const staffRole = await requireStaffRole(credential.user)
        setUser(credential.user)
        setRole(staffRole)
        return staffRole
      } catch (err) {
        // `not-staff` already signed out. Any other failure after the popup
        // (for example a token refresh error) must not leave a session open.
        if (!(err instanceof Error) || err.message !== 'not-staff') {
          await firebaseSignOut(auth)
        }
        setUser(null)
        setRole(null)
        throw err
      }
    } finally {
      holdAuthListener.current = false
    }
  }

  async function signOut() {
    await firebaseSignOut(auth)
  }

  return (
    <AuthContext.Provider value={{ user, role, loading, signIn, signInWithGoogle, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext)
  if (context === null) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
