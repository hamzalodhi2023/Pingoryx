import { AlertTriangle } from "lucide-react"
import DashboardLayout from '../components/layout/DashboardLayout'

export default function IncidentsPage() {
  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-2xl font-bold text-primary">Incidents</h2>
            <p className="text-gray-600">Track and manage API incidents</p>
          </div>
        </div>

        {/* Active Incidents */}
        <div>
          <h3 className="text-lg font-medium text-primary mb-4">
            Active Incidents
          </h3>

          <div className="bg-white rounded-xl border border-border p-12 text-center">
            <AlertTriangle size={48} className="text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-primary mb-2">No active incidents</h3>
            <p className="text-gray-600">
              Incidents will appear here when the monitoring worker detects API failures.
            </p>
          </div>
        </div>

        {/* Resolved Incidents Section */}
        <div className="mt-8">
          <h3 className="text-lg font-medium text-primary mb-4">
            Resolved Incidents
          </h3>
          <div className="bg-white rounded-xl border border-border p-6">
            <p className="text-gray-600 text-sm">
              No resolved incidents data available yet.
            </p>
            <p className="text-sm text-gray-500 mt-2">
              Incidents are automatically persisted to Supabase when the monitoring
              worker is implemented.
            </p>
          </div>
        </div>
      </div>
    </DashboardLayout>
  )
}