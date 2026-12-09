import { Link } from 'react-router-dom'
import { Button } from '../components/ui'
import { useNoIndex } from '../lib/seo'

export default function NotFoundPage() {
  useNoIndex('Page not found | Pingoryx')

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 text-center">
      <p className="text-sm font-medium text-accent">404</p>
      <h1 className="mt-2 text-2xl font-semibold text-ink">Page not found</h1>
      <p className="mt-1 max-w-sm text-sm text-muted">
        The page you were looking for does not exist or you no longer have access to it.
      </p>
      <div className="mt-6 flex gap-2">
        <Link to="/dashboard">
          <Button>Go to dashboard</Button>
        </Link>
        <Link to="/">
          <Button variant="secondary">Home</Button>
        </Link>
      </div>
    </div>
  )
}
