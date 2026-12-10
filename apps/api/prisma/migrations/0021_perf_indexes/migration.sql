BEGIN TRY

BEGIN TRAN;

-- CreateIndex
CREATE NONCLUSTERED INDEX [card_reviews_user_id_study_day_idx] ON [dbo].[card_reviews]([user_id], [study_day]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [question_attempts_user_id_study_day_idx] ON [dbo].[question_attempts]([user_id], [study_day]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [study_sessions_user_id_study_day_idx] ON [dbo].[study_sessions]([user_id], [study_day]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [exams_user_id_status_finished_at_idx] ON [dbo].[exams]([user_id], [status], [finished_at]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [plan_items_user_id_done_at_idx] ON [dbo].[plan_items]([user_id], [done_at]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [plan_items_user_id_date_idx] ON [dbo].[plan_items]([user_id], [date]);

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
