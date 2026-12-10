// GERADO por scratchpad/gen_fks.py a partir do schema.prisma. Não editar à mão: rode o gerador de novo
// quando uma relação mudar. Campo FK -> modelo alvo; usado para exigir que toda referência seja do mesmo dono.
export const FK_FIELDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  Card: { noteId: 'Note', sourceQuestionId: 'Question', topicId: 'Topic' },
  CardReview: { cardId: 'Card', reviewItemId: 'ReviewItem' },
  CardTag: { cardId: 'Card', tagId: 'Tag' },
  Domain: { trackId: 'Track' },
  Exam: { trackId: 'Track' },
  ExamQuestion: { cardId: 'Card', examId: 'Exam', questionId: 'Question' },
  Folder: { parentId: 'Folder' },
  Note: { folderId: 'Folder' },
  NoteTag: { noteId: 'Note', tagId: 'Tag' },
  NoteTopic: { noteId: 'Note', topicId: 'Topic' },
  PlanItem: { topicId: 'Topic', trackId: 'Track' },
  Question: { collectionId: 'QuestionCollection', noteId: 'Note', topicId: 'Topic' },
  QuestionAttempt: { questionId: 'Question' },
  QuestionOption: { questionId: 'Question' },
  QuestionTag: { questionId: 'Question', tagId: 'Tag' },
  ReviewItem: { cardId: 'Card' },
  StudySession: { topicId: 'Topic', trackId: 'Track' },
  Topic: { domainId: 'Domain', parentId: 'Topic', trackId: 'Track' },
};
