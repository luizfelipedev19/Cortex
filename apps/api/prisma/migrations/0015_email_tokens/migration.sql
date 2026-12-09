BEGIN TRY

BEGIN TRAN;

-- AlterTable
ALTER TABLE [dbo].[users] ADD [email_verified_at] DATETIME2;

-- Contas que já existiam entram como confirmadas (o e-mail passa a ser confirmado só nos cadastros novos).
-- EXEC: a coluna acabou de ser criada e o lote não a enxerga na compilação.
EXEC('UPDATE [dbo].[users] SET [email_verified_at] = [created_at]');

-- CreateTable
CREATE TABLE [dbo].[email_tokens] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [user_id] UNIQUEIDENTIFIER NOT NULL,
    [kind] NVARCHAR(10) NOT NULL,
    [email] NVARCHAR(254) NOT NULL,
    [token_hash] NVARCHAR(64) NOT NULL,
    [expires_at] DATETIME2 NOT NULL,
    [used_at] DATETIME2,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [email_tokens_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [email_tokens_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [email_tokens_token_hash_key] UNIQUE NONCLUSTERED ([token_hash])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [email_tokens_user_id_kind_idx] ON [dbo].[email_tokens]([user_id], [kind]);

-- AddForeignKey
ALTER TABLE [dbo].[email_tokens] ADD CONSTRAINT [email_tokens_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
