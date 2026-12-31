import './style.css';
import { SoundEngine } from './audio/soundEngine';
import { PokerEngine } from './poker/engine';
import { TableView } from './ui/tableView';

const appRoot = document.getElementById('app');
if (!appRoot) {
  throw new Error('Root element #app not found');
}

const sound = new SoundEngine();
const engine = new PokerEngine(true);
new TableView(appRoot, engine, sound);

// Seat the player immediately at the Iceberg Lounge table
engine.startNewHand();
