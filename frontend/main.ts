import '../components/SensorPanel.tsx'
import { render } from '@barefootjs/client/runtime'

const language = location.pathname === '/ja' ? 'ja' : 'en'
document.documentElement.lang = language
render(document.getElementById('app')!, 'SensorPanel', { initialLanguage: language })
