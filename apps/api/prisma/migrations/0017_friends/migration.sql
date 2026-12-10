BEGIN TRY

BEGIN TRAN;

-- AlterTable
ALTER TABLE [dbo].[users] ADD [friend_code] NVARCHAR(12) NULL;
ALTER TABLE [dbo].[users] ADD [friend_stats_visible] BIT NOT NULL CONSTRAINT [users_friend_stats_visible_df] DEFAULT 1;

-- Código único só entre os preenchidos (vários NULL são permitidos).
EXEC('CREATE UNIQUE NONCLUSTERED INDEX [users_friend_code_key] ON [dbo].[users]([friend_code]) WHERE [friend_code] IS NOT NULL');

-- CreateTable
CREATE TABLE [dbo].[friendships] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [requester_id] UNIQUEIDENTIFIER NOT NULL,
    [addressee_id] UNIQUEIDENTIFIER NOT NULL,
    [status] NVARCHAR(10) NOT NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [friendships_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    [accepted_at] DATETIME2,
    CONSTRAINT [friendships_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [friendships_pair_key] UNIQUE NONCLUSTERED ([requester_id],[addressee_id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [friendships_addressee_id_idx] ON [dbo].[friendships]([addressee_id]);

-- AddForeignKey
ALTER TABLE [dbo].[friendships] ADD CONSTRAINT [friendships_requester_id_fkey] FOREIGN KEY ([requester_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[friendships] ADD CONSTRAINT [friendships_addressee_id_fkey] FOREIGN KEY ([addressee_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
