import { demo } from '../../src/api'
import { mountApp } from '../../src/main'

if (demo) throw Error('Die produktive App darf nicht im Demomodus starten.')
mountApp()
