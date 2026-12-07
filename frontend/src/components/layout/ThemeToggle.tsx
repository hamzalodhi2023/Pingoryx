import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme, type ThemeChoice } from '../../context/ThemeContext'
import { cx } from '../ui'

const options: Array<{ value: ThemeChoice; label: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Light theme', icon: Sun },
  { value: 'dark', label: 'Dark theme', icon: Moon },
  { value: 'system', label: 'System theme', icon: Monitor },
]

export default function ThemeToggle() {
  const { theme, setTheme } = useTheme()

  return (
    <div
      className="flex items-center gap-0.5 rounded-lg border border-edge bg-panel p-0.5"
      role="group"
      aria-label="Theme"
    >
      {options.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          onClick={() => setTheme(value)}
          aria-label={label}
          aria-pressed={theme === value}
          title={label}
          className={cx(
            'rounded-md p-1.5 transition-colors',
            theme === value ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-canvas hover:text-ink',
          )}
        >
          <Icon size={15} aria-hidden />
        </button>
      ))}
    </div>
  )
}
