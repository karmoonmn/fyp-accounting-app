import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api'

export default function AcceptInvite() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const token = searchParams.get('token') || ''

  const [checking, setChecking] = useState(true)
  const [inviteInfo, setInviteInfo] = useState(null)
  const [validationError, setValidationError] = useState('')

  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function validate() {
      if (!token) {
        setValidationError(
          'Invalid invitation link. Please ask your company administrator to resend the invitation.',
        )
        setChecking(false)
        return
      }
      setChecking(true)
      setValidationError('')
      try {
        const res = await api(`/auth/invite/validate?token=${encodeURIComponent(token)}`)
        if (!cancelled) {
          setInviteInfo(res)
          if (res?.name) setName(res.name)
        }
      } catch (err) {
        if (!cancelled) {
          setValidationError(
            err instanceof Error
              ? err.message
              : 'This invitation link is invalid or has expired. Please ask your company administrator to resend the invitation.',
          )
        }
      } finally {
        if (!cancelled) setChecking(false)
      }
    }
    validate()
    return () => {
      cancelled = true
    }
  }, [token])

  async function handleSubmit(e) {
    e.preventDefault()
    setSubmitError('')
    if (password.length < 6) {
      setSubmitError('Password must be at least 6 characters.')
      return
    }
    if (password !== confirmPassword) {
      setSubmitError('Passwords do not match.')
      return
    }

    setBusy(true)
    try {
      const res = await api('/auth/invite/accept', {
        method: 'POST',
        body: { token, password, name: name.trim() || undefined },
      })
      setSuccessMsg(res?.message || 'Account activated! Redirecting to login...')
      setTimeout(() => {
        navigate('/login', { replace: true })
      }, 2000)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to activate account.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm border border-[#E5E7EB]">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[#111827]">Accept Invitation</h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Set your password to activate your company account.
          </p>
        </div>

        {checking ? (
          <div className="py-8 text-center text-sm text-[#6B7280]">
            Validating your invitation link...
          </div>
        ) : validationError ? (
          <div className="space-y-5">
            <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
              {validationError}
            </div>
            <Link
              to="/login"
              className="block w-full text-center rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F766E]/90"
            >
              Go to Login
            </Link>
          </div>
        ) : successMsg ? (
          <div className="space-y-5">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800">
              {successMsg}
            </div>
            <Link
              to="/login"
              className="block w-full text-center rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0F766E]/90"
            >
              Continue to Login
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="rounded-xl bg-[#F3F4F6] p-4 text-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Company</span>
                <span className="font-semibold text-[#111827]">{inviteInfo?.companyName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Email</span>
                <span className="font-semibold text-[#111827]">{inviteInfo?.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Role</span>
                <span className="font-semibold text-[#0F766E]">{inviteInfo?.role}</span>
              </div>
            </div>

            <label className="block text-[13px] font-bold text-[#374151]">
              Full Name
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="Your full name"
                className="mt-1 h-11 w-full rounded-xl border border-[#E5E7EB] px-3 text-sm font-normal focus:border-[#0F766E] focus:outline-none"
              />
            </label>

            <label className="block text-[13px] font-bold text-[#374151]">
              New Password *
              <input
                type="password"
                autoComplete="new-password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="At least 6 characters"
                className="mt-1 h-11 w-full rounded-xl border border-[#E5E7EB] px-3 text-sm font-normal focus:border-[#0F766E] focus:outline-none"
              />
            </label>

            <label className="block text-[13px] font-bold text-[#374151]">
              Confirm Password *
              <input
                type="password"
                autoComplete="new-password"
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                placeholder="Re-enter your password"
                className="mt-1 h-11 w-full rounded-xl border border-[#E5E7EB] px-3 text-sm font-normal focus:border-[#0F766E] focus:outline-none"
              />
            </label>

            {submitError ? (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                {submitError}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="w-full h-11 rounded-xl bg-[#0F766E] text-sm font-semibold text-white hover:bg-[#0F766E]/90 disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'Activating Account...' : 'Activate Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
