BEGIN TRY

BEGIN TRAN;

-- 1. Tabelas novas (FKs que dependem de cards/review_items vêm depois).

-- CreateTable
CREATE TABLE [dbo].[tracks] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [name] NVARCHAR(200) NOT NULL,
    [description] NVARCHAR(2000),
    [created_at] DATETIME2 NOT NULL CONSTRAINT [tracks_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL,
    CONSTRAINT [tracks_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[domains] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [track_id] UNIQUEIDENTIFIER NOT NULL,
    [name] NVARCHAR(200) NOT NULL,
    [weight_percent] INT NOT NULL,
    [position] INT NOT NULL CONSTRAINT [domains_position_df] DEFAULT 0,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [domains_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL,
    CONSTRAINT [domains_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[topics] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [track_id] UNIQUEIDENTIFIER NOT NULL,
    [domain_id] UNIQUEIDENTIFIER,
    [parent_id] UNIQUEIDENTIFIER,
    [name] NVARCHAR(200) NOT NULL,
    [position] INT NOT NULL CONSTRAINT [topics_position_df] DEFAULT 0,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [topics_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL,
    CONSTRAINT [topics_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[notes] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [title] NVARCHAR(200) NOT NULL,
    [body_md] NVARCHAR(max) NOT NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [notes_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL,
    [deleted_at] DATETIME2,
    CONSTRAINT [notes_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[note_topics] (
    [note_id] UNIQUEIDENTIFIER NOT NULL,
    [topic_id] UNIQUEIDENTIFIER NOT NULL,
    CONSTRAINT [note_topics_pkey] PRIMARY KEY CLUSTERED ([note_id],[topic_id])
);

-- CreateTable
CREATE TABLE [dbo].[tags] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [name] NVARCHAR(64) NOT NULL,
    CONSTRAINT [tags_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [tags_name_key] UNIQUE NONCLUSTERED ([name])
);

-- CreateTable
CREATE TABLE [dbo].[note_tags] (
    [note_id] UNIQUEIDENTIFIER NOT NULL,
    [tag_id] UNIQUEIDENTIFIER NOT NULL,
    CONSTRAINT [note_tags_pkey] PRIMARY KEY CLUSTERED ([note_id],[tag_id])
);

-- CreateTable
CREATE TABLE [dbo].[card_tags] (
    [card_id] UNIQUEIDENTIFIER NOT NULL,
    [tag_id] UNIQUEIDENTIFIER NOT NULL,
    CONSTRAINT [card_tags_pkey] PRIMARY KEY CLUSTERED ([card_id],[tag_id])
);

-- CreateTable
CREATE TABLE [dbo].[review_items] (
    [id] UNIQUEIDENTIFIER NOT NULL,
    [card_id] UNIQUEIDENTIFIER NOT NULL,
    [variant] NVARCHAR(8) NOT NULL,
    [state] NVARCHAR(16) NOT NULL CONSTRAINT [review_items_state_df] DEFAULT 'new',
    [ease] FLOAT(53) NOT NULL CONSTRAINT [review_items_ease_df] DEFAULT 2.5,
    [interval_days] INT NOT NULL CONSTRAINT [review_items_interval_days_df] DEFAULT 0,
    [repetitions] INT NOT NULL CONSTRAINT [review_items_repetitions_df] DEFAULT 0,
    [next_review] DATETIME2 NOT NULL,
    [last_reviewed_at] DATETIME2,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [review_items_created_at_df] DEFAULT CURRENT_TIMESTAMP,
    [updated_at] DATETIME2 NOT NULL,
    [deleted_at] DATETIME2,
    CONSTRAINT [review_items_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [review_items_card_id_variant_key] UNIQUE NONCLUSTERED ([card_id],[variant])
);

-- CreateTable
CREATE TABLE [dbo].[settings] (
    [key] NVARCHAR(64) NOT NULL,
    [value] NVARCHAR(4000) NOT NULL,
    CONSTRAINT [settings_pkey] PRIMARY KEY CLUSTERED ([key])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [domains_track_id_idx] ON [dbo].[domains]([track_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [topics_track_id_parent_id_idx] ON [dbo].[topics]([track_id], [parent_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [topics_domain_id_idx] ON [dbo].[topics]([domain_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [topics_parent_id_idx] ON [dbo].[topics]([parent_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [notes_deleted_at_updated_at_idx] ON [dbo].[notes]([deleted_at], [updated_at]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [note_topics_topic_id_idx] ON [dbo].[note_topics]([topic_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [note_tags_tag_id_idx] ON [dbo].[note_tags]([tag_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [card_tags_tag_id_idx] ON [dbo].[card_tags]([tag_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [review_items_state_deleted_at_next_review_idx] ON [dbo].[review_items]([state], [deleted_at], [next_review]);

-- AddForeignKey
ALTER TABLE [dbo].[domains] ADD CONSTRAINT [domains_track_id_fkey] FOREIGN KEY ([track_id]) REFERENCES [dbo].[tracks]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[topics] ADD CONSTRAINT [topics_track_id_fkey] FOREIGN KEY ([track_id]) REFERENCES [dbo].[tracks]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[topics] ADD CONSTRAINT [topics_domain_id_fkey] FOREIGN KEY ([domain_id]) REFERENCES [dbo].[domains]([id]) ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[topics] ADD CONSTRAINT [topics_parent_id_fkey] FOREIGN KEY ([parent_id]) REFERENCES [dbo].[topics]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[note_topics] ADD CONSTRAINT [note_topics_note_id_fkey] FOREIGN KEY ([note_id]) REFERENCES [dbo].[notes]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[note_topics] ADD CONSTRAINT [note_topics_topic_id_fkey] FOREIGN KEY ([topic_id]) REFERENCES [dbo].[topics]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[note_tags] ADD CONSTRAINT [note_tags_note_id_fkey] FOREIGN KEY ([note_id]) REFERENCES [dbo].[notes]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[note_tags] ADD CONSTRAINT [note_tags_tag_id_fkey] FOREIGN KEY ([tag_id]) REFERENCES [dbo].[tags]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[card_tags] ADD CONSTRAINT [card_tags_card_id_fkey] FOREIGN KEY ([card_id]) REFERENCES [dbo].[cards]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[card_tags] ADD CONSTRAINT [card_tags_tag_id_fkey] FOREIGN KEY ([tag_id]) REFERENCES [dbo].[tags]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[review_items] ADD CONSTRAINT [review_items_card_id_fkey] FOREIGN KEY ([card_id]) REFERENCES [dbo].[cards]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- 2. cards: colunas novas (preview nullable até o backfill) e review_items.
-- AlterTable
ALTER TABLE [dbo].[cards] ADD [note_id] UNIQUEIDENTIFIER,
[preview] NVARCHAR(200),
[topic_id] UNIQUEIDENTIFIER;

-- AddForeignKey
ALTER TABLE [dbo].[cards] ADD CONSTRAINT [cards_note_id_fkey] FOREIGN KEY ([note_id]) REFERENCES [dbo].[notes]([id]) ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[cards] ADD CONSTRAINT [cards_topic_id_fkey] FOREIGN KEY ([topic_id]) REFERENCES [dbo].[topics]([id]) ON DELETE SET NULL ON UPDATE NO ACTION;

-- Backfill (EXEC: o batch não compila referências a colunas criadas no próprio batch)
EXEC('UPDATE [dbo].[cards] SET [preview] = LEFT([front_md], 160);');

-- updated_at do item = o do card em DATETIME2(3): o Prisma lê/escreve ms, e a trava otimista do answer
-- (where updatedAt = lido) nunca casaria com a precisão de 1/300 s do CURRENT_TIMESTAMP.
EXEC('INSERT INTO [dbo].[review_items] ([id], [card_id], [variant], [state], [ease], [interval_days], [repetitions], [next_review], [last_reviewed_at], [updated_at], [deleted_at])
SELECT NEWID(), c.[id], N''fwd'', c.[state], c.[ease], c.[interval_days], c.[repetitions], COALESCE(c.[next_review], c.[created_at]),
  (SELECT MAX(cr.[reviewed_at]) FROM [dbo].[card_reviews] cr WHERE cr.[card_id] = c.[id]),
  CAST(c.[updated_at] AS DATETIME2(3)), c.[deleted_at]
FROM [dbo].[cards] c;');

-- AlterTable
ALTER TABLE [dbo].[cards] ALTER COLUMN [preview] NVARCHAR(200) NOT NULL;

-- 3. card_reviews: colunas nullable, backfill e NOT NULL.
-- AlterTable
ALTER TABLE [dbo].[card_reviews] ADD [review_item_id] UNIQUEIDENTIFIER,
[study_day] DATE,
[was_new] BIT;

-- study_day: aproximação com o fuso padrão (America/Sao_Paulo, UTC-3 fixo); o histórico não guarda o fuso.
EXEC('UPDATE cr SET cr.[review_item_id] = ri.[id], cr.[was_new] = 0, cr.[study_day] = CAST(DATEADD(hour, -3, cr.[reviewed_at]) AS date)
FROM [dbo].[card_reviews] cr
JOIN [dbo].[review_items] ri ON ri.[card_id] = cr.[card_id] AND ri.[variant] = N''fwd'';');

-- AlterTable
ALTER TABLE [dbo].[card_reviews] ALTER COLUMN [review_item_id] UNIQUEIDENTIFIER NOT NULL;
ALTER TABLE [dbo].[card_reviews] ALTER COLUMN [study_day] DATE NOT NULL;
ALTER TABLE [dbo].[card_reviews] ALTER COLUMN [was_new] BIT NOT NULL;

-- DropForeignKey
ALTER TABLE [dbo].[card_reviews] DROP CONSTRAINT [card_reviews_card_id_fkey];

-- AddForeignKey
ALTER TABLE [dbo].[card_reviews] ADD CONSTRAINT [card_reviews_card_id_fkey] FOREIGN KEY ([card_id]) REFERENCES [dbo].[cards]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[card_reviews] ADD CONSTRAINT [card_reviews_review_item_id_fkey] FOREIGN KEY ([review_item_id]) REFERENCES [dbo].[review_items]([id]) ON DELETE CASCADE ON UPDATE NO ACTION;

-- CreateIndex
CREATE NONCLUSTERED INDEX [card_reviews_review_item_id_idx] ON [dbo].[card_reviews]([review_item_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [card_reviews_study_day_was_new_response_ms_idx] ON [dbo].[card_reviews]([study_day], [was_new], [response_ms]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [card_reviews_reviewed_at_idx] ON [dbo].[card_reviews]([reviewed_at]);

-- 4. cards: remove índice, default constraints (nomes da 0001) e colunas SM-2.
-- DropIndex
DROP INDEX [cards_state_next_review_idx] ON [dbo].[cards];

-- DropDefaultConstraints
ALTER TABLE [dbo].[cards] DROP CONSTRAINT [cards_state_df], [cards_ease_df], [cards_interval_days_df], [cards_repetitions_df];

-- AlterTable
ALTER TABLE [dbo].[cards] DROP COLUMN [ease],
[interval_days],
[next_review],
[repetitions],
[state];

-- CreateIndex
CREATE NONCLUSTERED INDEX [cards_deleted_at_created_at_idx] ON [dbo].[cards]([deleted_at], [created_at]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [cards_note_id_idx] ON [dbo].[cards]([note_id]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [cards_topic_id_idx] ON [dbo].[cards]([topic_id]);

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
