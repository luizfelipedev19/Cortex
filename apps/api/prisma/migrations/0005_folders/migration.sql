BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[folders] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [parent_id] UNIQUEIDENTIFIER,
    [name] NVARCHAR(120) NOT NULL,
    [position] INT NOT NULL CONSTRAINT [folders_position_df] DEFAULT 0,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [folders_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL,
    CONSTRAINT [folders_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- AlterTable
ALTER TABLE [dbo].[notes] ADD [folder_id] UNIQUEIDENTIFIER,
[position] INT NOT NULL CONSTRAINT [notes_position_df] DEFAULT 0;

-- CreateIndex
CREATE NONCLUSTERED INDEX [folders_parent_id_position_idx] ON [dbo].[folders]([parent_id], [position]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [notes_folder_id_position_idx] ON [dbo].[notes]([folder_id], [position]);

-- AddForeignKey
ALTER TABLE [dbo].[folders] ADD CONSTRAINT [folders_parent_id_fkey] FOREIGN KEY ([parent_id]) REFERENCES [dbo].[folders]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[notes] ADD CONSTRAINT [notes_folder_id_fkey] FOREIGN KEY ([folder_id]) REFERENCES [dbo].[folders]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
