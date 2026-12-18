import { createRoot } from 'react-dom/client'
import '@aws-amplify/ui-react/styles.css'
import '@fontsource-variable/red-hat-display'
import '@fontsource-variable/commissioner'
import '@fontsource-variable/red-hat-mono'
import '@fontsource/instrument-serif/400-italic.css'
import './styles.css'
import { App } from './App.tsx'

createRoot(document.getElementById('root')!).render(<App />)
