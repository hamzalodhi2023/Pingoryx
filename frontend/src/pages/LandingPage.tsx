import { Link } from 'react-router-dom'
import { Monitor, Shield, Zap, BarChart3, Globe, Bell, AlertTriangle } from 'lucide-react'

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white">
      {/* Navigation */}
      <nav className="border-b border-border bg-white/95 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center gap-2">
              <Monitor className="text-accent" size={28} />
              <span className="text-xl font-bold text-primary">Pingoryx</span>
            </div>
            <div className="flex items-center gap-4">
              <Link to="/sign-in" className="text-gray-600 hover:text-gray-900 font-medium">
                Sign In
              </Link>
              <Link
                to="/sign-up"
                className="bg-accent text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-600 transition-colors"
              >
                Get Started Free
              </Link>
            </div>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto text-center">
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-primary mb-6">
            Monitor Your APIs<br />with Confidence
          </h1>
          <p className="text-xl text-gray-600 mb-8 max-w-2xl mx-auto">
            Pingoryx is a free, professional API monitoring platform. Track uptime, response times,
            and incidents across all your endpoints.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              to="/sign-up"
              className="bg-accent text-white px-8 py-3 rounded-lg font-semibold text-lg hover:bg-blue-600 transition-colors"
            >
              Start Monitoring Free
            </Link>
            <Link
              to="/sign-in"
              className="border border-border text-gray-700 px-8 py-3 rounded-lg font-semibold text-lg hover:bg-gray-50 transition-colors"
            >
              Sign In
            </Link>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-16 bg-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-center text-primary mb-12">
            Everything you need to monitor your APIs
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[
              { icon: Monitor, title: 'API Monitoring', desc: 'Monitor any HTTP endpoint with configurable checks' },
              { icon: Zap, title: 'Fast Detection', desc: 'Get alerted quickly when your APIs go down' },
              { icon: BarChart3, title: 'Analytics', desc: 'Track response times, uptime, and trends' },
              { icon: AlertTriangle, title: 'Incident Tracking', desc: 'Manage incidents with severity levels and resolution' },
              { icon: Shield, title: 'Secure', desc: 'Enterprise-grade security with Clerk and Supabase' },
              { icon: Bell, title: 'Notifications', desc: 'Email, SMS, and webhook notifications (free tier)' },
            ].map((feature, i) => (
              <div key={i} className="bg-white p-6 rounded-xl border border-border shadow-sm">
                <feature.icon className="text-accent mb-4" size={32} />
                <h3 className="text-lg font-semibold text-primary mb-2">{feature.title}</h3>
                <p className="text-gray-600">{feature.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-center text-primary mb-12">How it works</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              { step: '1', title: 'Add Monitors', desc: 'Add your API endpoints with custom check intervals' },
              { step: '2', title: 'Monitor', desc: 'We check your APIs and track response times' },
              { step: '3', title: 'Get Alerts', desc: 'Receive notifications when things go wrong' },
            ].map((item, i) => (
              <div key={i} className="text-center">
                <div className="w-12 h-12 bg-accent text-white rounded-full flex items-center justify-center text-xl font-bold mx-auto mb-4">
                  {item.step}
                </div>
                <h3 className="text-lg font-semibold text-primary mb-2">{item.title}</h3>
                <p className="text-gray-600">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section className="py-16 bg-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl font-bold text-primary mb-4">100% Free</h2>
          <p className="text-xl text-gray-600 mb-8">
            Pingoryx is completely free. No hidden fees, no credit card required.
          </p>
          <div className="bg-white p-8 rounded-xl border border-border max-w-md mx-auto">
            <h3 className="text-2xl font-bold text-primary mb-4">Free Tier</h3>
            <ul className="text-left space-y-3 text-gray-600">
              <li className="flex items-center gap-2">
                <Globe size={16} className="text-success" /> Unlimited monitors
              </li>
              <li className="flex items-center gap-2">
                <Globe size={16} className="text-success" /> 1-minute check intervals
              </li>
              <li className="flex items-center gap-2">
                <Globe size={16} className="text-success" /> Email notifications
              </li>
              <li className="flex items-center gap-2">
                <Globe size={16} className="text-success" /> 30-day history
              </li>
            </ul>
            <Link
              to="/sign-up"
              className="block mt-6 bg-accent text-white px-6 py-3 rounded-lg font-semibold hover:bg-blue-600 transition-colors"
            >
              Get Started Free
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-8 border-t border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center text-gray-500">
          <p>&copy; 2026 Pingoryx. Built with free-tier services.</p>
        </div>
      </footer>
    </div>
  )
}