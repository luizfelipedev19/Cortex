BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[note_images] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [user_id] UNIQUEIDENTIFIER NOT NULL,
    [content_type] NVARCHAR(32) NOT NULL,
    [data] VARBINARY(max) NOT NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [note_images_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [note_images_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [note_images_user_id_idx] ON [dbo].[note_images]([user_id]);

-- AddForeignKey
ALTER TABLE [dbo].[note_images] ADD CONSTRAINT [note_images_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
