import './index.css';
import { preparerLangue } from './langue/init';

// Les écrans sont chargés une fois la langue posée : un import statique serait évalué sans attendre le dictionnaire, et
// les textes gardés dans une constante de module resteraient en français (D-472).
await preparerLangue();
await import('./demarrage');
