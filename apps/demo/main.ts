import { demo } from '../../src/api'
import { restartDemo } from '../../src/demo'
import { mountApp } from '../../src/main'

if (!demo) throw Error('Die Vorführdemo darf nicht mit Echtdaten starten.')
if (location.search === '?praesentation=1') {
  restartDemo()
  history.replaceState(null, '', location.pathname)
}
mountApp()
