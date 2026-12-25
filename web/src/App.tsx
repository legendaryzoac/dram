import { useState } from 'react'
import SiteNav from './components/SiteNav'
import SiteFooter from './components/SiteFooter'
import BottleList from './components/BottleList'
import BottleDetail from './components/BottleDetail'
import BottleForm from './components/BottleForm'
import ScanPage from './components/ScanPage'
import AccountPage from './components/AccountPage'
import PairingPage from './components/PairingPage'
import TastingPage from './components/TastingPage'
import AuthModal from './components/AuthModal'
import { AuthProvider } from './components/AuthContext'
import { useRoute } from './lib/router'
import { USE_MOCK } from './lib/api'

function Routed({ onRequireAuth }: { onRequireAuth: () => void }) {
  const route = useRoute()
  // Keys reset per-screen state (form fields, open note form, in-flight data)
  // when navigating between instances of the same component — e.g. detail ->
  // detail via a recommendation, or add -> edit.
  switch (route.name) {
    case 'detail':
      return (
        <BottleDetail
          key={route.id}
          id={route.id}
          logNote={route.logNote}
          onRequireAuth={onRequireAuth}
        />
      )
    case 'add':
      return <BottleForm key={`add-${route.family}`} initialFamily={route.family} />
    case 'scan':
      return <ScanPage onRequireAuth={onRequireAuth} />
    case 'edit':
      return <BottleForm key={`edit-${route.id}`} editId={route.id} />
    case 'pair':
      return <PairingPage onRequireAuth={onRequireAuth} />
    case 'account':
      return <AccountPage onRequireAuth={onRequireAuth} />
    // Deliberately absent from the nav: reached by the link a host shares.
    case 'tasting':
      return <TastingPage initialCode={route.code} onRequireAuth={onRequireAuth} />
    case 'list':
    default:
      // Keyed by family so hopping between the cabinet and the coffee bar
      // resets search + filters (their vocabularies don't overlap).
      return (
        <BottleList
          key={route.family}
          family={route.family}
          onRequireAuth={onRequireAuth}
        />
      )
  }
}

function Inner() {
  const [authOpen, setAuthOpen] = useState(false)
  const route = useRoute()

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteNav
        badge={USE_MOCK ? 'Demo data' : undefined}
        active={
          route.name === 'list'
            ? route.family
            : route.name === 'pair'
              ? 'pair'
              : undefined
        }
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pt-[100px] pb-6 sm:px-8">
        <Routed onRequireAuth={() => setAuthOpen(true)} />

        <SiteFooter
          note={
            USE_MOCK
              ? 'Demo mode: changes stay in this browser.'
              : undefined
          }
          onSignIn={() => setAuthOpen(true)}
        />
      </main>

      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Inner />
    </AuthProvider>
  )
}
