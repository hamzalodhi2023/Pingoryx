import { useParams, useNavigate } from 'react-router-dom'
import DashboardLayout from '../components/layout/DashboardLayout'
import { ArrowLeft } from 'lucide-react'

export default function MonitorDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <button
          onClick={() => navigate('/monitors')}
          className="flex items-center gap-2 text-gray-600 hover:text-gray-900"
        >
          <ArrowLeft size={20} />
          Back to Monitors
        </button>

        <div className="bg-white rounded-xl border border-border p-8 text-center">
          <div className="w-16 h-16 bg-accent text-white rounded-full flex items-center justify-center text-xl font-bold mx-auto mb-4">
            ?
          </div>
          <h3 className="text-lg font-semibold text-primary mb-2">
            Monitor Details
          </h3>
          <p className="text-gray-600 mb-4">
            Monitor ID: {id}
          </p>
          <p className="text-sm text-gray-500">
            Detailed monitor view with check history and response time charts
            will be available after backend integration.
          </p>
        </div>
      </div>
    </DashboardLayout>
  )
}