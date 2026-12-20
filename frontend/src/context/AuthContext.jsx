import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
} from 'firebase/auth'
import { auth } from '../firebase'
import { api, setGlobalCompanyId } from '../api'

export function mapFirebaseErrorToMessage(code, defaultMsg = 'Authentication failed. Please try again.') {
  const errors = {
    'auth/invalid-credential': 'Incorrect email or password. Please try again.',
    'auth/invalid-login-credentials': 'Incorrect email or password. Please try again.',
    'auth/user-not-found': 'No account found with this email address.',
    'auth/wrong-password': 'Incorrect password. Please try again.',
    'auth/missing-password': 'Please enter your password.',
    'auth/missing-email': 'Please enter your email address.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/user-disabled': 'This account has been disabled. Please contact your administrator.',
    'auth/email-already-in-use': 'This email address is already registered.',
    'auth/email-already-exists': 'An account with this email address already exists.',
    'auth/weak-password': 'Password must be at least 6 characters long.',
    'auth/requires-recent-login': 'For your security, please log out and log in again before making this change.',
    'auth/too-many-requests': 'Too many failed attempts. Please wait a few minutes and try again.',
    'auth/operation-not-allowed': 'Email/password sign-in is currently disabled.',
    'auth/network-request-failed': 'Network error. Please check your internet connection and try again.',
    'auth/popup-closed-by-user': 'Sign-in was cancelled.',
    'auth/expired-action-code': 'This link has expired. Please request a new one.',
    'auth/invalid-action-code': 'This link is invalid or has already been used.',
    'auth/credential-already-in-use': 'This account is already linked to another sign-in method.',
    'auth/unauthorized-domain': 'This domain is not authorized for sign-in.',
    'auth/invalid-api-key': 'Sign-in service is misconfigured. Please contact support.',
    'auth/internal-error': 'Something went wrong with the sign-in service. Please try again.',
  }
  if (code && errors[code]) {
    return errors[code]
  }
  if (typeof defaultMsg === 'string' && defaultMsg && !defaultMsg.includes('Firebase:') && !defaultMsg.includes('auth/')) {
    return defaultMsg
  }
  return 'Authentication failed. Please check your email and password and try again.'
}

export const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(null)
  const [idToken, setIdToken] = useState(null)
  const [me, setMe] = useState(null)
  const [loading, setLoading] = useState(true)
  const [meError, setMeError] = useState(null)

  const refreshMe = useCallback(async (token) => {
    if (!token) {
      setMe(null)
      setMeError(null)
      setGlobalCompanyId(null)
      return
    }
    try {
      setMeError(null)
      const profile = await api('/auth/me', { token })
      setMe(profile)
      setGlobalCompanyId(profile.companyId)
    } catch (e) {
      setMe(null)
      setGlobalCompanyId(null)
      setMeError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    return onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user)
      if (!user) {
        setIdToken(null)
        setMe(null)
        setMeError(null)
        setLoading(false)
        return
      }
      try {
        const token = await user.getIdToken()
        setIdToken(token)
        await refreshMe(token)
      } catch (e) {
        setMeError(e instanceof Error ? e.message : String(e))
        setIdToken(null)
        setMe(null)
      } finally {
        setLoading(false)
      }
    })
  }, [refreshMe])

  const signIn = useCallback(async (email, password, opts = {}) => {
    setMeError(null)
    const remember = Boolean(opts.remember)
    await setPersistence(
      auth,
      remember ? browserLocalPersistence : browserSessionPersistence,
    )
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password)
    } catch (err) {
      throw new Error(mapFirebaseErrorToMessage(err.code, err.message))
    }
  }, [])

  const signUpFirebase = useCallback(async (email, password) => {
    setMeError(null)
    try {
      await createUserWithEmailAndPassword(auth, email.trim(), password)
    } catch (err) {
      throw new Error(mapFirebaseErrorToMessage(err.code, err.message))
    }
  }, [])

  const signOut = useCallback(async () => {
    setMeError(null)
    await firebaseSignOut(auth)
  }, [])

  const resetPassword = useCallback(async (email) => {
    setMeError(null)
    try {
      await sendPasswordResetEmail(auth, email.trim())
    } catch (err) {
      throw new Error(mapFirebaseErrorToMessage(err.code, err.message))
    }
  }, [])

  const getFreshToken = useCallback(async () => {
    const u = auth.currentUser
    if (!u) return null
    return u.getIdToken(true)
  }, [])

  const value = useMemo(
    () => ({
      firebaseUser,
      idToken,
      me,
      meError,
      loading,
      signIn,
      signUpFirebase,
      signOut,
      refreshMe,
      getFreshToken,
      resetPassword,
    }),
    [
      firebaseUser,
      idToken,
      me,
      meError,
      loading,
      signIn,
      signUpFirebase,
      signOut,
      refreshMe,
      getFreshToken,
      resetPassword,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return ctx
}
