import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import ProtectedRoute from './ProtectedRoute.jsx'

// Storage keys used by apiClient.js
const USER_KEY = 'hrs_uok_user'
const ACCESS_TOKEN_KEY = 'hrs_uok_access_token'

function renderAdminPage(roles) {
  return render(
    <MemoryRouter initialEntries={['/admin']}>
      <Routes>
        <Route path="/login" element={<div>LOGIN PAGE</div>} />
        <Route path="/student" element={<div>STUDENT HOME</div>} />
        <Route
          path="/admin"
          element={
            <ProtectedRoute roles={roles}>
              <div>ADMIN PAGE</div>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  )
}

function signIn(role) {
  localStorage.setItem(ACCESS_TOKEN_KEY, 'test-token')
  localStorage.setItem(USER_KEY, JSON.stringify({ role }))
}

describe('ProtectedRoute', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('sends a signed-out visitor to the login page', () => {
    renderAdminPage(['Registrar'])
    expect(screen.getByText('LOGIN PAGE')).toBeTruthy()
    expect(screen.queryByText('ADMIN PAGE')).toBeNull()
  })

  it('shows the page to a signed-in user with the right role', () => {
    signIn('Registrar')
    renderAdminPage(['Registrar'])
    expect(screen.getByText('ADMIN PAGE')).toBeTruthy()
  })

  it("sends a signed-in user with the wrong role to their own home", () => {
    signIn('Student')
    renderAdminPage(['Registrar'])
    expect(screen.getByText('STUDENT HOME')).toBeTruthy()
    expect(screen.queryByText('ADMIN PAGE')).toBeNull()
  })

  it('lets any signed-in user through when no roles are given', () => {
    signIn('Student')
    renderAdminPage(undefined)
    expect(screen.getByText('ADMIN PAGE')).toBeTruthy()
  })
})
