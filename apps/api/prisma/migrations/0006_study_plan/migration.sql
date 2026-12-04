BEGIN TRY

BEGIN TRAN;

-- CreateTable
CREATE TABLE [dbo].[plan_items] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [track_id] UNIQUEIDENTIFIER NOT NULL,
    [date] DATE NOT NULL,
    [kind] NVARCHAR(8) NOT NULL,
    [topic_id] UNIQUEIDENTIFIER,
    [title] NVARCHAR(300) NOT NULL,
    [minutes] INT NOT NULL,
    [done_at] DATETIME2,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [plan_items_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [plan_items_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [plan_items_track_id_date_idx] ON [dbo].[plan_items]([track_id], [date]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [plan_items_date_idx] ON [dbo].[plan_items]([date]);

-- AddForeignKey
ALTER TABLE [dbo].[plan_items] ADD CONSTRAINT [plan_items_track_id_fkey] FOREIGN KEY ([track_id]) REFERENCES [dbo].[tracks]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[plan_items] ADD CONSTRAINT [plan_items_topic_id_fkey] FOREIGN KEY ([topic_id]) REFERENCES [dbo].[topics]([id]) ON DELETE SET NULL ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
