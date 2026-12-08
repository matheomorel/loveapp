export type Mood = {
  level: number
  label: string
  color: string
  face: string
  feelings: string[]
  extras: string[]
}

export const moodChoices: Mood[] = [
  { level: 1, label: 'Très mauvais', color: '#7868ad', face: '😢', feelings: ['Triste', 'Accablé', 'Refusé', 'Impuissant', 'Honteux'], extras: ['Blessé', 'Déprimé', 'Vide'] },
  { level: 2, label: 'Mauvais', color: '#568bbf', face: '🙁', feelings: ['Anxieux', 'Irrité', 'Solitaire', 'Inquiet', 'Déçu'], extras: ['Stressé', 'Frustré', 'Mal à l’aise'] },
  { level: 3, label: 'Tranquille', color: '#50aaa6', face: '😌', feelings: ['Engourdi', 'Neutre', 'Fatigué', 'Plat', 'Légèrement ennuyé'], extras: ['Calme', 'Distrait', 'Serein'] },
  { level: 4, label: 'Bon', color: '#6da96d', face: '🙂', feelings: ['Satisfait', 'Détendu', 'Assuré', 'Plein d’espoir', 'Reconnaissant'], extras: ['À l’aise', 'Motivé', 'Confiant'] },
  { level: 5, label: 'Très bon', color: '#e69a55', face: '😊', feelings: ['Joyeux', 'Ravi', 'Aimé', 'Accompli', 'Énergique'], extras: ['Rayonnant', 'Enthousiaste', 'Fier'] },
]

export function getMoodAppearance(level: number): Mood {
  return moodChoices.find((mood) => mood.level === level) ?? moodChoices[2]
}
