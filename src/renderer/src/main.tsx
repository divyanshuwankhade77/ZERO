import React from 'react'
import ReactDOM from 'react-dom/client'
import { LazyMotion, MotionConfig, domMax } from 'motion/react'
// Fonts are bundled with the app (nothing is downloaded at runtime).
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '@fontsource-variable/space-grotesk'
import App from './App'
import MiniApp from './mini/MiniApp'
import './index.css'

// The floating mini chat loads this same page with "#mini".
const isMini = window.location.hash === '#mini'
if (isMini) {
  document.documentElement.classList.add('mini')
  document.body.className = 'text-fog-100 antialiased'
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <LazyMotion features={domMax} strict>
      {/* "user": follow the Windows "Animation effects" setting. */}
      <MotionConfig reducedMotion="user">
        {isMini ? <MiniApp /> : <App />}
      </MotionConfig>
    </LazyMotion>
  </React.StrictMode>
)
