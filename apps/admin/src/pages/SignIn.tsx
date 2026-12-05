import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { Button, Card, Input } from '@ferro-maps/ui'
import { useAuth } from '../contexts/AuthContext'
import ferroBirdIcon from '../assets/ferro-bird-icon.png'
import { homeFor } from '../lib/roles'
import { mapError, mapGoogleError, type FirebaseErrorLike } from '../lib/signInErrors'

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
      />
    </svg>
  )
}

export default function SignIn() {
  const { signIn, signInWithGoogle } = useAuth()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [pending, setPending] = useState<'password' | 'google' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [errorTone, setErrorTone] = useState<'error' | 'info'>('error')

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending) return
    setError(null)
    setPending('password')
    try {
      const role = await signIn(email, password)
      navigate(homeFor(role))
    } catch (err) {
      setErrorTone('error')
      setError(mapError(err as FirebaseErrorLike))
    } finally {
      setPending(null)
    }
  }

  async function handleGoogle() {
    if (pending) return
    setError(null)
    setPending('google')
    try {
      const role = await signInWithGoogle()
      navigate(homeFor(role))
    } catch (err) {
      const notice = mapGoogleError(err as FirebaseErrorLike)
      setErrorTone(notice.tone)
      setError(notice.text)
    } finally {
      setPending(null)
    }
  }

  return (
    <div className="min-h-screen bg-ferro-tint flex items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <div className="flex flex-col items-center gap-4 mb-6">
          <img
            src={ferroBirdIcon}
            alt="Ferro the Bird"
            className="w-16 h-16 rounded-card shadow-md"
          />
          <div className="text-center">
            <h1 className="text-xl font-semibold text-gray-900">Admin sign in</h1>
            <p className="text-sm text-gray-500 mt-1">Ferro Maps internal access only</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />

          <div className="relative">
            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-[30px] text-gray-400 hover:text-gray-600 focus:outline-none"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>

          {error && (
            <p className={errorTone === 'info' ? 'text-sm text-gray-600' : 'text-sm text-red-600'} role="alert">
              {error}
            </p>
          )}

          <Button type="submit" disabled={pending !== null} className="w-full mt-2">
            {pending === 'password' ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>

        <div className="my-4 flex items-center gap-3">
          <div className="h-px flex-1 bg-gray-200" />
          <span className="text-xs text-gray-400">or</span>
          <div className="h-px flex-1 bg-gray-200" />
        </div>

        <Button
          type="button"
          variant="secondary"
          disabled={pending !== null}
          onClick={handleGoogle}
          className="w-full gap-2"
        >
          {pending === 'google' ? (
            'Signing in...'
          ) : (
            <>
              <GoogleMark />
              Sign in with Google
            </>
          )}
        </Button>
      </Card>
    </div>
  )
}
