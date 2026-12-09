BEGIN TRY

BEGIN TRAN;

-- AlterTable
ALTER TABLE [dbo].[cards] ADD [source_question_id] UNIQUEIDENTIFIER;

-- CreateIndex
CREATE NONCLUSTERED INDEX [cards_source_question_id_idx] ON [dbo].[cards]([source_question_id]);

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
