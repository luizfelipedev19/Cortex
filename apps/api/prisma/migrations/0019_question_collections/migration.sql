BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[question_collections] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [user_id] UNIQUEIDENTIFIER NOT NULL,
    [name] NVARCHAR(120) NOT NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [question_collections_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [question_collections_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- AlterTable
ALTER TABLE [dbo].[questions] ADD [collection_id] UNIQUEIDENTIFIER NULL;

-- CreateIndex
CREATE NONCLUSTERED INDEX [question_collections_user_id_idx] ON [dbo].[question_collections]([user_id]);
CREATE NONCLUSTERED INDEX [questions_collection_id_idx] ON [dbo].[questions]([collection_id]);

-- AddForeignKey
ALTER TABLE [dbo].[question_collections] ADD CONSTRAINT [question_collections_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[questions] ADD CONSTRAINT [questions_collection_id_fkey] FOREIGN KEY ([collection_id]) REFERENCES [dbo].[question_collections]([id]) ON DELETE SET NULL ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
