import { Scene } from './components/3d/Scene'
import { Overlay } from './components/ui/Overlay'

export default function App() {
  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#07080b]">
      <Scene />
      <Overlay />
    </main>
  )
}
