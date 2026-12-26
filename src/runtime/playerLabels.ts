// Player text labels: every word the player itself shows or speaks, in 48
// languages, with per-course overrides (Course settings > Player >
// Text labels). The author's own button labels (Next, Back, Submit) stay
// in PlayerSettings; picking a language rewrites those too.
import type { PlayerSettings } from '../schema/types';
import { AR, HE, JA, KO, PL, RU, SV, TR, ZH } from './playerLabelsMore';
import * as WORLD from './playerLabelsWorld';

export const LABELS_EN = {
  next: 'Next',
  back: 'Back',
  submit: 'Submit',
  finish: 'Finish',
  nextLocked: 'Finish this slide to continue',
  courseMenu: 'Course menu',
  contents: 'Contents',
  search: 'Search',
  searchCourse: 'Search the course',
  noMatches: 'No slides match',
  oneMatch: '1 slide matches',
  manyMatches: '{n} slides match',
  showNav: 'Show navigation',
  hideNav: 'Hide navigation',
  slideOf: '{name}, slide {n} of {total}',
  progressOf: 'Slide {n} of {total}',
  shortOf: '{n} of {total}',
  transcript: 'Transcript',
  notes: 'Notes',
  resources: 'Resources',
  glossary: 'Glossary',
  close: 'Close',
  language: 'Language',
  noNotes: 'This slide has no notes.',
  noCaptions: 'This slide has no captions.',
  play: 'Play',
  pause: 'Pause',
  replay: 'Replay',
  seek: 'Seek the slide timeline',
  seekValue: '{t} of {d} seconds',
  showCaptions: 'Show captions',
  hideCaptions: 'Hide captions',
  a11ySettings: 'Accessibility settings',
  keyShortcuts: 'Keyboard shortcuts',
  reduceMotion: 'Reduce motion',
  largerCaptions: 'Larger captions',
  textSize: 'Text size',
  textSpacing: 'More space in text',
  backgroundAudio: 'Background audio',
  mute: 'Mute',
  unmute: 'Unmute',
  volume: 'Volume',
  speed: 'Playback speed',
  fullScreen: 'Full screen',
  exitFullScreen: 'Exit full screen',
  courseControls: 'Course controls',
  courseEnded: 'Course ended',
  finishedCourse: 'You have finished the course',
  exitedCourse: 'You have exited the course',
  yourScore: 'Your score: {score}%',
  progressSaved: 'Your progress was saved. You can close this window.',
  welcomeBack: 'Welcome back',
  resumeQuestion: 'Do you want to pick up where you left off?',
  resume: 'Resume',
  startOver: 'Start over',
  fitHint: 'This slide is laid out for a wide screen.',
  fitHintTurn: 'Turn your phone sideways',
  fitHintPinch: ', or pinch to zoom.',
  dismiss: 'Dismiss',
  correctAnswer: 'Correct answer',
  notCorrectAnswer: 'Not a correct answer',
  placedCorrectly: 'Placed correctly',
  notPlacedCorrectly: 'Not placed correctly',
  noticeClick: 'Click your answer first.',
  noticeChoose: 'Choose an answer first.',
  noticeDrag: 'Drag an item onto a target first.',
  noticeType: 'Type an answer first.',
  results: '{title} results',
  question: 'Question',
  result: 'Result',
  correct: 'Correct',
  incorrect: 'Incorrect',
  notAnswered: 'Not answered',
  noQuestions: 'No questions.',
  score: 'Score: {score}',
  notScored: 'not scored yet',
  passMark: '(pass mark {pass}%)',
  passed: 'Passed.',
  notPassed: 'Not passed.',
  pointsOf: '{earned} of {max} points',
  timeLeft: 'Time left: {time}',
  timeUsed: 'Time used: {time}',
  timeUp: 'Time is up.',
  oneMinuteLeft: 'One minute left.'
};

export type LabelKey = keyof typeof LABELS_EN;
export type Labels = Record<LabelKey, string>;

const ES: Labels = {
  next: 'Siguiente', back: 'Atrás', submit: 'Enviar', finish: 'Terminar',
  nextLocked: 'Termine esta diapositiva para continuar',
  courseMenu: 'Menú del curso', contents: 'Contenido', search: 'Buscar', searchCourse: 'Buscar en el curso',
  noMatches: 'Ninguna diapositiva coincide', oneMatch: '1 diapositiva coincide', manyMatches: '{n} diapositivas coinciden',
  showNav: 'Mostrar navegación', hideNav: 'Ocultar navegación',
  slideOf: '{name}, diapositiva {n} de {total}', progressOf: 'Diapositiva {n} de {total}', shortOf: '{n} de {total}',
  language: 'Idioma', transcript: 'Transcripción', notes: 'Notas', resources: 'Recursos', glossary: 'Glosario', close: 'Cerrar',
  noNotes: 'Esta diapositiva no tiene notas.', noCaptions: 'Esta diapositiva no tiene subtítulos.',
  play: 'Reproducir', pause: 'Pausa', replay: 'Repetir', seek: 'Mover la línea de tiempo', seekValue: '{t} de {d} segundos',
  showCaptions: 'Mostrar subtítulos', hideCaptions: 'Ocultar subtítulos',
  a11ySettings: 'Opciones de accesibilidad', keyShortcuts: 'Atajos de teclado', reduceMotion: 'Reducir movimiento', largerCaptions: 'Subtítulos más grandes', textSize: 'Tamaño del texto', textSpacing: 'Más espacio en el texto', backgroundAudio: 'Audio de fondo',
  mute: 'Silenciar', unmute: 'Activar sonido', volume: 'Volumen', speed: 'Velocidad de reproducción',
  fullScreen: 'Pantalla completa', exitFullScreen: 'Salir de pantalla completa',
  courseControls: 'Controles del curso', courseEnded: 'Curso terminado',
  finishedCourse: 'Ha terminado el curso', exitedCourse: 'Ha salido del curso', yourScore: 'Su puntuación: {score}%',
  progressSaved: 'Su progreso se guardó. Puede cerrar esta ventana.',
  welcomeBack: 'Bienvenido de nuevo', resumeQuestion: '¿Quiere continuar donde lo dejó?', resume: 'Continuar', startOver: 'Empezar de nuevo',
  fitHint: 'Esta diapositiva está diseñada para una pantalla ancha.', fitHintTurn: 'Gire el teléfono', fitHintPinch: ' o pellizque para hacer zoom.',
  dismiss: 'Descartar',
  correctAnswer: 'Respuesta correcta', notCorrectAnswer: 'No es una respuesta correcta', placedCorrectly: 'Colocado correctamente', notPlacedCorrectly: 'No colocado correctamente',
  noticeClick: 'Primero haga clic en su respuesta.', noticeChoose: 'Primero elija una respuesta.', noticeDrag: 'Primero arrastre un elemento a un destino.', noticeType: 'Primero escriba una respuesta.',
  results: 'Resultados de {title}', question: 'Pregunta', result: 'Resultado', correct: 'Correcta', incorrect: 'Incorrecta', notAnswered: 'Sin responder',
  noQuestions: 'No hay preguntas.', score: 'Puntuación: {score}', notScored: 'aún sin puntuar', passMark: '(nota para aprobar {pass}%)', passed: 'Aprobado.', notPassed: 'No aprobado.', pointsOf: '{earned} de {max} puntos',
  timeLeft: 'Tiempo restante: {time}', timeUsed: 'Tiempo usado: {time}', timeUp: 'Se acabó el tiempo.', oneMinuteLeft: 'Queda un minuto.'
};

const FR: Labels = {
  next: 'Suivant', back: 'Précédent', submit: 'Valider', finish: 'Terminer',
  nextLocked: 'Terminez cette diapositive pour continuer',
  courseMenu: 'Menu du cours', contents: 'Sommaire', search: 'Rechercher', searchCourse: 'Rechercher dans le cours',
  noMatches: 'Aucune diapositive ne correspond', oneMatch: '1 diapositive correspond', manyMatches: '{n} diapositives correspondent',
  showNav: 'Afficher la navigation', hideNav: 'Masquer la navigation',
  slideOf: '{name}, diapositive {n} sur {total}', progressOf: 'Diapositive {n} sur {total}', shortOf: '{n} sur {total}',
  language: 'Langue', transcript: 'Transcription', notes: 'Notes', resources: 'Ressources', glossary: 'Glossaire', close: 'Fermer',
  noNotes: 'Cette diapositive n’a pas de notes.', noCaptions: 'Cette diapositive n’a pas de sous-titres.',
  play: 'Lecture', pause: 'Pause', replay: 'Relire', seek: 'Se déplacer dans la diapositive', seekValue: '{t} sur {d} secondes',
  showCaptions: 'Afficher les sous-titres', hideCaptions: 'Masquer les sous-titres',
  a11ySettings: 'Paramètres d’accessibilité', keyShortcuts: 'Raccourcis clavier', reduceMotion: 'Réduire les animations', largerCaptions: 'Sous-titres plus grands', textSize: 'Taille du texte', textSpacing: 'Texte plus espacé', backgroundAudio: 'Audio de fond',
  mute: 'Couper le son', unmute: 'Rétablir le son', volume: 'Volume', speed: 'Vitesse de lecture',
  fullScreen: 'Plein écran', exitFullScreen: 'Quitter le plein écran',
  courseControls: 'Commandes du cours', courseEnded: 'Cours terminé',
  finishedCourse: 'Vous avez terminé le cours', exitedCourse: 'Vous avez quitté le cours', yourScore: 'Votre score : {score} %',
  progressSaved: 'Votre progression a été enregistrée. Vous pouvez fermer cette fenêtre.',
  welcomeBack: 'Bon retour', resumeQuestion: 'Voulez-vous reprendre là où vous vous êtes arrêté ?', resume: 'Reprendre', startOver: 'Recommencer',
  fitHint: 'Cette diapositive est conçue pour un écran large.', fitHintTurn: 'Tournez votre téléphone', fitHintPinch: ' ou pincez pour zoomer.',
  dismiss: 'Fermer',
  correctAnswer: 'Bonne réponse', notCorrectAnswer: 'Mauvaise réponse', placedCorrectly: 'Bien placé', notPlacedCorrectly: 'Mal placé',
  noticeClick: 'Cliquez d’abord sur votre réponse.', noticeChoose: 'Choisissez d’abord une réponse.', noticeDrag: 'Faites d’abord glisser un élément sur une cible.', noticeType: 'Saisissez d’abord une réponse.',
  results: 'Résultats : {title}', question: 'Question', result: 'Résultat', correct: 'Correct', incorrect: 'Incorrect', notAnswered: 'Sans réponse',
  noQuestions: 'Aucune question.', score: 'Score : {score}', notScored: 'pas encore noté', passMark: '(seuil de réussite {pass} %)', passed: 'Réussi.', notPassed: 'Non réussi.', pointsOf: '{earned} points sur {max}',
  timeLeft: 'Temps restant : {time}', timeUsed: 'Temps écoulé : {time}', timeUp: 'Le temps est écoulé.', oneMinuteLeft: 'Il reste une minute.'
};

const DE: Labels = {
  next: 'Weiter', back: 'Zurück', submit: 'Absenden', finish: 'Beenden',
  nextLocked: 'Schließen Sie diese Folie ab, um fortzufahren',
  courseMenu: 'Kursmenü', contents: 'Inhalt', search: 'Suchen', searchCourse: 'Im Kurs suchen',
  noMatches: 'Keine Folie gefunden', oneMatch: '1 Folie gefunden', manyMatches: '{n} Folien gefunden',
  showNav: 'Navigation einblenden', hideNav: 'Navigation ausblenden',
  slideOf: '{name}, Folie {n} von {total}', progressOf: 'Folie {n} von {total}', shortOf: '{n} von {total}',
  language: 'Sprache', transcript: 'Transkript', notes: 'Notizen', resources: 'Ressourcen', glossary: 'Glossar', close: 'Schließen',
  noNotes: 'Diese Folie hat keine Notizen.', noCaptions: 'Diese Folie hat keine Untertitel.',
  play: 'Abspielen', pause: 'Pause', replay: 'Erneut abspielen', seek: 'In der Folie springen', seekValue: '{t} von {d} Sekunden',
  showCaptions: 'Untertitel einblenden', hideCaptions: 'Untertitel ausblenden',
  a11ySettings: 'Einstellungen zur Barrierefreiheit', keyShortcuts: 'Tastenkürzel', reduceMotion: 'Bewegung reduzieren', largerCaptions: 'Größere Untertitel', textSize: 'Textgröße', textSpacing: 'Mehr Textabstand', backgroundAudio: 'Hintergrundmusik',
  mute: 'Stumm', unmute: 'Ton an', volume: 'Lautstärke', speed: 'Wiedergabegeschwindigkeit',
  fullScreen: 'Vollbild', exitFullScreen: 'Vollbild beenden',
  courseControls: 'Kurssteuerung', courseEnded: 'Kurs beendet',
  finishedCourse: 'Sie haben den Kurs abgeschlossen', exitedCourse: 'Sie haben den Kurs verlassen', yourScore: 'Ihr Ergebnis: {score} %',
  progressSaved: 'Ihr Fortschritt wurde gespeichert. Sie können dieses Fenster schließen.',
  welcomeBack: 'Willkommen zurück', resumeQuestion: 'Möchten Sie dort weitermachen, wo Sie aufgehört haben?', resume: 'Fortsetzen', startOver: 'Neu beginnen',
  fitHint: 'Diese Folie ist für einen breiten Bildschirm gestaltet.', fitHintTurn: 'Drehen Sie Ihr Telefon', fitHintPinch: ' oder zoomen Sie mit zwei Fingern.',
  dismiss: 'Schließen',
  correctAnswer: 'Richtige Antwort', notCorrectAnswer: 'Keine richtige Antwort', placedCorrectly: 'Richtig platziert', notPlacedCorrectly: 'Nicht richtig platziert',
  noticeClick: 'Klicken Sie zuerst auf Ihre Antwort.', noticeChoose: 'Wählen Sie zuerst eine Antwort.', noticeDrag: 'Ziehen Sie zuerst ein Element auf ein Ziel.', noticeType: 'Geben Sie zuerst eine Antwort ein.',
  results: 'Ergebnisse: {title}', question: 'Frage', result: 'Ergebnis', correct: 'Richtig', incorrect: 'Falsch', notAnswered: 'Nicht beantwortet',
  noQuestions: 'Keine Fragen.', score: 'Ergebnis: {score}', notScored: 'noch nicht bewertet', passMark: '(Bestehensgrenze {pass} %)', passed: 'Bestanden.', notPassed: 'Nicht bestanden.', pointsOf: '{earned} von {max} Punkten',
  timeLeft: 'Verbleibende Zeit: {time}', timeUsed: 'Verstrichene Zeit: {time}', timeUp: 'Die Zeit ist abgelaufen.', oneMinuteLeft: 'Noch eine Minute.'
};

const PT: Labels = {
  next: 'Avançar', back: 'Voltar', submit: 'Enviar', finish: 'Concluir',
  nextLocked: 'Conclua este slide para continuar',
  courseMenu: 'Menu do curso', contents: 'Conteúdo', search: 'Pesquisar', searchCourse: 'Pesquisar no curso',
  noMatches: 'Nenhum slide encontrado', oneMatch: '1 slide encontrado', manyMatches: '{n} slides encontrados',
  showNav: 'Mostrar navegação', hideNav: 'Ocultar navegação',
  slideOf: '{name}, slide {n} de {total}', progressOf: 'Slide {n} de {total}', shortOf: '{n} de {total}',
  language: 'Idioma', transcript: 'Transcrição', notes: 'Notas', resources: 'Recursos', glossary: 'Glossário', close: 'Fechar',
  noNotes: 'Este slide não tem notas.', noCaptions: 'Este slide não tem legendas.',
  play: 'Reproduzir', pause: 'Pausar', replay: 'Repetir', seek: 'Avançar ou voltar no slide', seekValue: '{t} de {d} segundos',
  showCaptions: 'Mostrar legendas', hideCaptions: 'Ocultar legendas',
  a11ySettings: 'Configurações de acessibilidade', keyShortcuts: 'Atalhos de teclado', reduceMotion: 'Reduzir movimento', largerCaptions: 'Legendas maiores', textSize: 'Tamanho do texto', textSpacing: 'Mais espaçamento no texto', backgroundAudio: 'Áudio de fundo',
  mute: 'Silenciar', unmute: 'Ativar som', volume: 'Volume', speed: 'Velocidade de reprodução',
  fullScreen: 'Tela cheia', exitFullScreen: 'Sair da tela cheia',
  courseControls: 'Controles do curso', courseEnded: 'Curso encerrado',
  finishedCourse: 'Você concluiu o curso', exitedCourse: 'Você saiu do curso', yourScore: 'Sua pontuação: {score}%',
  progressSaved: 'Seu progresso foi salvo. Você pode fechar esta janela.',
  welcomeBack: 'Bem-vindo de volta', resumeQuestion: 'Deseja continuar de onde parou?', resume: 'Continuar', startOver: 'Recomeçar',
  fitHint: 'Este slide foi feito para uma tela larga.', fitHintTurn: 'Gire o celular', fitHintPinch: ' ou use o gesto de pinça para ampliar.',
  dismiss: 'Dispensar',
  correctAnswer: 'Resposta correta', notCorrectAnswer: 'Não é uma resposta correta', placedCorrectly: 'Colocado corretamente', notPlacedCorrectly: 'Não colocado corretamente',
  noticeClick: 'Clique primeiro na sua resposta.', noticeChoose: 'Escolha uma resposta primeiro.', noticeDrag: 'Arraste primeiro um item até um destino.', noticeType: 'Digite uma resposta primeiro.',
  results: 'Resultados de {title}', question: 'Pergunta', result: 'Resultado', correct: 'Correta', incorrect: 'Incorreta', notAnswered: 'Sem resposta',
  noQuestions: 'Nenhuma pergunta.', score: 'Pontuação: {score}', notScored: 'ainda sem pontuação', passMark: '(nota mínima {pass}%)', passed: 'Aprovado.', notPassed: 'Não aprovado.', pointsOf: '{earned} de {max} pontos',
  timeLeft: 'Tempo restante: {time}', timeUsed: 'Tempo usado: {time}', timeUp: 'O tempo acabou.', oneMinuteLeft: 'Falta um minuto.'
};

const IT: Labels = {
  next: 'Avanti', back: 'Indietro', submit: 'Invia', finish: 'Fine',
  nextLocked: 'Completa questa diapositiva per continuare',
  courseMenu: 'Menu del corso', contents: 'Indice', search: 'Cerca', searchCourse: 'Cerca nel corso',
  noMatches: 'Nessuna diapositiva trovata', oneMatch: '1 diapositiva trovata', manyMatches: '{n} diapositive trovate',
  showNav: 'Mostra navigazione', hideNav: 'Nascondi navigazione',
  slideOf: '{name}, diapositiva {n} di {total}', progressOf: 'Diapositiva {n} di {total}', shortOf: '{n} di {total}',
  language: 'Lingua', transcript: 'Trascrizione', notes: 'Note', resources: 'Risorse', glossary: 'Glossario', close: 'Chiudi',
  noNotes: 'Questa diapositiva non ha note.', noCaptions: 'Questa diapositiva non ha sottotitoli.',
  play: 'Riproduci', pause: 'Pausa', replay: 'Riproduci di nuovo', seek: 'Scorri la diapositiva', seekValue: '{t} di {d} secondi',
  showCaptions: 'Mostra sottotitoli', hideCaptions: 'Nascondi sottotitoli',
  a11ySettings: 'Impostazioni di accessibilità', keyShortcuts: 'Scorciatoie da tastiera', reduceMotion: 'Riduci movimento', largerCaptions: 'Sottotitoli più grandi', textSize: 'Dimensione del testo', textSpacing: 'Testo più spaziato', backgroundAudio: 'Audio di sottofondo',
  mute: 'Disattiva audio', unmute: 'Attiva audio', volume: 'Volume', speed: 'Velocità di riproduzione',
  fullScreen: 'Schermo intero', exitFullScreen: 'Esci da schermo intero',
  courseControls: 'Controlli del corso', courseEnded: 'Corso terminato',
  finishedCourse: 'Hai completato il corso', exitedCourse: 'Sei uscito dal corso', yourScore: 'Il tuo punteggio: {score}%',
  progressSaved: 'I tuoi progressi sono stati salvati. Puoi chiudere questa finestra.',
  welcomeBack: 'Bentornato', resumeQuestion: 'Vuoi riprendere da dove avevi lasciato?', resume: 'Riprendi', startOver: 'Ricomincia',
  fitHint: 'Questa diapositiva è pensata per uno schermo largo.', fitHintTurn: 'Ruota il telefono', fitHintPinch: ' o allarga con due dita per ingrandire.',
  dismiss: 'Chiudi',
  correctAnswer: 'Risposta corretta', notCorrectAnswer: 'Risposta non corretta', placedCorrectly: 'Posizionato correttamente', notPlacedCorrectly: 'Non posizionato correttamente',
  noticeClick: 'Fai prima clic sulla tua risposta.', noticeChoose: 'Scegli prima una risposta.', noticeDrag: 'Trascina prima un elemento su un obiettivo.', noticeType: 'Scrivi prima una risposta.',
  results: 'Risultati di {title}', question: 'Domanda', result: 'Risultato', correct: 'Corretta', incorrect: 'Errata', notAnswered: 'Senza risposta',
  noQuestions: 'Nessuna domanda.', score: 'Punteggio: {score}', notScored: 'non ancora valutato', passMark: '(soglia di superamento {pass}%)', passed: 'Superato.', notPassed: 'Non superato.', pointsOf: '{earned} punti su {max}',
  timeLeft: 'Tempo rimasto: {time}', timeUsed: 'Tempo trascorso: {time}', timeUp: 'Il tempo è scaduto.', oneMinuteLeft: 'Manca un minuto.'
};

const NL: Labels = {
  next: 'Volgende', back: 'Vorige', submit: 'Verzenden', finish: 'Voltooien',
  nextLocked: 'Rond deze dia af om verder te gaan',
  courseMenu: 'Cursusmenu', contents: 'Inhoud', search: 'Zoeken', searchCourse: 'Zoeken in de cursus',
  noMatches: 'Geen dia’s gevonden', oneMatch: '1 dia gevonden', manyMatches: '{n} dia’s gevonden',
  showNav: 'Navigatie tonen', hideNav: 'Navigatie verbergen',
  slideOf: '{name}, dia {n} van {total}', progressOf: 'Dia {n} van {total}', shortOf: '{n} van {total}',
  language: 'Taal', transcript: 'Transcriptie', notes: 'Notities', resources: 'Bronnen', glossary: 'Woordenlijst', close: 'Sluiten',
  noNotes: 'Deze dia heeft geen notities.', noCaptions: 'Deze dia heeft geen ondertiteling.',
  play: 'Afspelen', pause: 'Pauzeren', replay: 'Opnieuw afspelen', seek: 'Door de dia spoelen', seekValue: '{t} van {d} seconden',
  showCaptions: 'Ondertiteling tonen', hideCaptions: 'Ondertiteling verbergen',
  a11ySettings: 'Toegankelijkheidsinstellingen', keyShortcuts: 'Sneltoetsen', reduceMotion: 'Minder beweging', largerCaptions: 'Grotere ondertiteling', textSize: 'Tekstgrootte', textSpacing: 'Meer tekstafstand', backgroundAudio: 'Achtergrondgeluid',
  mute: 'Dempen', unmute: 'Dempen opheffen', volume: 'Volume', speed: 'Afspeelsnelheid',
  fullScreen: 'Volledig scherm', exitFullScreen: 'Volledig scherm sluiten',
  courseControls: 'Cursusbediening', courseEnded: 'Cursus beëindigd',
  finishedCourse: 'Je hebt de cursus voltooid', exitedCourse: 'Je hebt de cursus verlaten', yourScore: 'Je score: {score}%',
  progressSaved: 'Je voortgang is opgeslagen. Je kunt dit venster sluiten.',
  welcomeBack: 'Welkom terug', resumeQuestion: 'Wil je verdergaan waar je gebleven was?', resume: 'Verdergaan', startOver: 'Opnieuw beginnen',
  fitHint: 'Deze dia is gemaakt voor een breed scherm.', fitHintTurn: 'Draai je telefoon', fitHintPinch: ' of knijp om in te zoomen.',
  dismiss: 'Sluiten',
  correctAnswer: 'Goed antwoord', notCorrectAnswer: 'Geen goed antwoord', placedCorrectly: 'Goed geplaatst', notPlacedCorrectly: 'Niet goed geplaatst',
  noticeClick: 'Klik eerst op je antwoord.', noticeChoose: 'Kies eerst een antwoord.', noticeDrag: 'Sleep eerst een item naar een doel.', noticeType: 'Typ eerst een antwoord.',
  results: 'Resultaten van {title}', question: 'Vraag', result: 'Resultaat', correct: 'Goed', incorrect: 'Fout', notAnswered: 'Niet beantwoord',
  noQuestions: 'Geen vragen.', score: 'Score: {score}', notScored: 'nog geen score', passMark: '(slaaggrens {pass}%)', passed: 'Geslaagd.', notPassed: 'Niet geslaagd.', pointsOf: '{earned} van {max} punten',
  timeLeft: 'Resterende tijd: {time}', timeUsed: 'Gebruikte tijd: {time}', timeUp: 'De tijd is om.', oneMinuteLeft: 'Nog één minuut.'
};

// One of playerLabelsWorld's texts as labels, read when it is first needed.
function world(text: string): { readonly labels: Labels } {
  let made: Labels | undefined;
  return {
    get labels() {
      if (!made) {
        const words = text.split(/\|\n?/);
        made = Object.fromEntries(Object.keys(LABELS_EN).map((k, i) => [k, words[i] ?? LABELS_EN[k as LabelKey]])) as Labels;
      }
      return made;
    }
  };
}
const inWorld = (code: string, name: string, text: string, rtl?: boolean) => {
  const w = world(text);
  return { code, name, ...(rtl ? { rtl } : {}), get labels() { return w.labels; } };
};

// rtl: the player is laid out right to left (Storyline's RTL player).
export const PLAYER_LANGUAGES: { code: string; name: string; labels: Labels; rtl?: boolean }[] = [
  { code: 'en', name: 'English', labels: LABELS_EN },
  { code: 'es', name: 'Español (Spanish)', labels: ES },
  { code: 'fr', name: 'Français (French)', labels: FR },
  { code: 'de', name: 'Deutsch (German)', labels: DE },
  { code: 'pt', name: 'Português (Portuguese)', labels: PT },
  { code: 'it', name: 'Italiano (Italian)', labels: IT },
  { code: 'nl', name: 'Nederlands (Dutch)', labels: NL },
  { code: 'pl', name: 'Polski (Polish)', labels: PL },
  { code: 'sv', name: 'Svenska (Swedish)', labels: SV },
  { code: 'tr', name: 'Türkçe (Turkish)', labels: TR },
  { code: 'ru', name: 'Русский (Russian)', labels: RU },
  { code: 'ar', name: 'العربية (Arabic)', labels: AR, rtl: true },
  { code: 'he', name: 'עברית (Hebrew)', labels: HE, rtl: true },
  { code: 'ja', name: '日本語 (Japanese)', labels: JA },
  { code: 'ko', name: '한국어 (Korean)', labels: KO },
  { code: 'zh', name: '中文 (Chinese, Simplified)', labels: ZH },
  inWorld('zh-TW', '繁體中文 (Chinese, Traditional)', WORLD.ZH_TW),
  inWorld('bg', 'Български (Bulgarian)', WORLD.BG),
  inWorld('ca', 'Català (Catalan)', WORLD.CA),
  inWorld('cs', 'Čeština (Czech)', WORLD.CS),
  inWorld('da', 'Dansk (Danish)', WORLD.DA),
  inWorld('el', 'Ελληνικά (Greek)', WORLD.EL),
  inWorld('fa', 'فارسی (Persian)', WORLD.FA, true),
  inWorld('fi', 'Suomi (Finnish)', WORLD.FI),
  inWorld('fil', 'Filipino', WORLD.FIL),
  inWorld('hi', 'हिन्दी (Hindi)', WORLD.HI),
  inWorld('hr', 'Hrvatski (Croatian)', WORLD.HR),
  inWorld('hu', 'Magyar (Hungarian)', WORLD.HU),
  inWorld('id', 'Bahasa Indonesia (Indonesian)', WORLD.ID),
  inWorld('ms', 'Bahasa Melayu (Malay)', WORLD.MS),
  inWorld('nb', 'Norsk (Norwegian)', WORLD.NB),
  inWorld('ro', 'Română (Romanian)', WORLD.RO),
  inWorld('sk', 'Slovenčina (Slovak)', WORLD.SK),
  inWorld('th', 'ไทย (Thai)', WORLD.TH),
  inWorld('uk', 'Українська (Ukrainian)', WORLD.UK),
  inWorld('vi', 'Tiếng Việt (Vietnamese)', WORLD.VI),
  inWorld('af', 'Afrikaans', WORLD.AF),
  inWorld('bn', 'বাংলা (Bengali)', WORLD.BN),
  inWorld('et', 'Eesti (Estonian)', WORLD.ET),
  inWorld('gl', 'Galego (Galician)', WORLD.GL),
  inWorld('is', 'Íslenska (Icelandic)', WORLD.IS),
  inWorld('lt', 'Lietuvių (Lithuanian)', WORLD.LT),
  inWorld('lv', 'Latviešu (Latvian)', WORLD.LV),
  inWorld('sl', 'Slovenščina (Slovenian)', WORLD.SL),
  inWorld('sr', 'Српски (Serbian)', WORLD.SR),
  inWorld('sw', 'Kiswahili (Swahili)', WORLD.SW),
  inWorld('ta', 'தமிழ் (Tamil)', WORLD.TA),
  inWorld('ur', 'اردو (Urdu)', WORLD.UR, true)
];

// Regional languages a course can also be in. The player uses the parent
// language's words for these.
export const MORE_LANGUAGES: { code: string; name: string }[] = [
  { code: 'es-419', name: 'Español latinoamericano (Spanish, Latin America)' },
  { code: 'fr-CA', name: 'Français canadien (French, Canada)' },
  { code: 'pt-BR', name: 'Português do Brasil (Portuguese, Brazil)' }
];

// "fr-CA" speaks French.
export const playerLanguage = (code: string | undefined) =>
  PLAYER_LANGUAGES.find((l) => l.code === code) ?? PLAYER_LANGUAGES.find((l) => l.code === code?.split('-')[0]);

// Right-to-left player: the language's own setting, or the author's
// PlayerSettings.rtl on top ('auto' or absent = follow the language).
export function isRtlPlayer(settings: Pick<PlayerSettings, 'language' | 'rtl'> | undefined): boolean {
  if (settings?.rtl === true || settings?.rtl === false) return settings.rtl;
  return Boolean(playerLanguage(settings?.language)?.rtl);
}

export function languageLabels(code: string | undefined): Labels {
  return playerLanguage(code)?.labels ?? LABELS_EN;
}

// The course's labels: its language, then the author's own wording on top.
export function playerLabels(settings: Pick<PlayerSettings, 'language' | 'labels'> | undefined): Labels {
  const base = languageLabels(settings?.language);
  const own = settings?.labels;
  if (!own) return base;
  const out = { ...base };
  for (const k of Object.keys(own) as LabelKey[]) {
    const v = own[k];
    if (k in out && typeof v === 'string' && v.trim()) out[k] = v;
  }
  return out;
}

// Fill {name} slots.
export function fmt(text: string, vars: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

// The runtime keeps its question notices in English; this maps them.
const NOTICE_KEYS: Record<string, LabelKey> = {
  [LABELS_EN.noticeClick]: 'noticeClick',
  [LABELS_EN.noticeChoose]: 'noticeChoose',
  [LABELS_EN.noticeDrag]: 'noticeDrag',
  [LABELS_EN.noticeType]: 'noticeType'
};
export function noticeText(labels: Labels, notice: string): string {
  const k = NOTICE_KEYS[notice];
  return k ? labels[k] : notice;
}

// Rows for the Text labels editor, in the order the player shows them.
export const LABEL_GROUPS: { title: string; keys: LabelKey[] }[] = [
  { title: 'Buttons', keys: ['next', 'back', 'submit', 'finish', 'nextLocked'] },
  { title: 'Menu', keys: ['courseMenu', 'contents', 'search', 'searchCourse', 'noMatches', 'oneMatch', 'manyMatches', 'showNav', 'hideNav'] },
  { title: 'Slide position', keys: ['slideOf', 'progressOf', 'shortOf'] },
  { title: 'Side panels', keys: ['transcript', 'notes', 'resources', 'glossary', 'language', 'close', 'noNotes', 'noCaptions'] },
  { title: 'Playback', keys: ['play', 'pause', 'replay', 'seek', 'seekValue', 'showCaptions', 'hideCaptions', 'mute', 'unmute', 'volume', 'speed', 'fullScreen', 'exitFullScreen', 'courseControls'] },
  { title: 'Accessibility menu', keys: ['a11ySettings', 'keyShortcuts', 'reduceMotion', 'largerCaptions', 'textSize', 'textSpacing', 'backgroundAudio'] },
  { title: 'Start and end', keys: ['welcomeBack', 'resumeQuestion', 'resume', 'startOver', 'courseEnded', 'finishedCourse', 'exitedCourse', 'yourScore', 'progressSaved'] },
  { title: 'Phones', keys: ['fitHint', 'fitHintTurn', 'fitHintPinch', 'dismiss'] },
  { title: 'Questions', keys: ['noticeClick', 'noticeChoose', 'noticeDrag', 'noticeType', 'correctAnswer', 'notCorrectAnswer', 'placedCorrectly', 'notPlacedCorrectly'] },
  { title: 'Printed results', keys: ['results', 'question', 'result', 'correct', 'incorrect', 'notAnswered', 'noQuestions', 'score', 'notScored', 'passMark', 'passed', 'notPassed', 'pointsOf'] },
  { title: 'Timed quizzes', keys: ['timeLeft', 'timeUsed', 'timeUp', 'oneMinuteLeft'] }
];
