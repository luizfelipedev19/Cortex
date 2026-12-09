BEGIN TRY

BEGIN TRAN;

-- users: e-mail e nome de exibição no lugar de username (login passa a ser por e-mail)
ALTER TABLE [dbo].[users] ADD [email] NVARCHAR(254) NULL, [display_name] NVARCHAR(80) NULL;
EXEC(N'UPDATE [dbo].[users] SET [display_name] = [username], [email] = CASE WHEN CHARINDEX(''@'', [username]) > 0 THEN LOWER([username]) ELSE LOWER(REPLACE([username], '' '', ''.'')) + ''@cortex.local'' END;');
EXEC(N'ALTER TABLE [dbo].[users] ALTER COLUMN [email] NVARCHAR(254) NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[users] ALTER COLUMN [display_name] NVARCHAR(80) NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[users] ADD CONSTRAINT [users_email_key] UNIQUE NONCLUSTERED ([email]);');
ALTER TABLE [dbo].[users] DROP CONSTRAINT [users_username_key];
ALTER TABLE [dbo].[users] DROP COLUMN [username];

-- Dono dos dados já existentes: o usuário mais antigo (instalação de um usuário só).
DECLARE @owner UNIQUEIDENTIFIER = (SELECT TOP 1 [id] FROM [dbo].[users] ORDER BY [created_at]);

ALTER TABLE [dbo].[tracks] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[domains] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[topics] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[notes] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[folders] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[note_topics] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[tags] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[note_tags] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[card_tags] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[cards] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[review_items] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[card_reviews] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[questions] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[question_options] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[question_tags] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[question_attempts] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[exams] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[exam_questions] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[study_sessions] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[settings] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[plan_items] ADD [user_id] UNIQUEIDENTIFIER NULL;
ALTER TABLE [dbo].[achievements] ADD [user_id] UNIQUEIDENTIFIER NULL;

EXEC sp_executesql N'UPDATE [dbo].[tracks] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[domains] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[topics] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[notes] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[folders] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[note_topics] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[tags] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[note_tags] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[card_tags] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[cards] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[review_items] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[card_reviews] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[questions] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[question_options] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[question_tags] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[question_attempts] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[exams] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[exam_questions] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[study_sessions] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[settings] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[plan_items] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;
EXEC sp_executesql N'UPDATE [dbo].[achievements] SET [user_id] = @o;', N'@o UNIQUEIDENTIFIER', @o = @owner;

EXEC(N'ALTER TABLE [dbo].[tracks] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[domains] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[topics] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[notes] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[folders] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[note_topics] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[tags] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[note_tags] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[card_tags] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[cards] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[review_items] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[card_reviews] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[questions] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[question_options] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[question_tags] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[question_attempts] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[exams] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[exam_questions] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[study_sessions] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[settings] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[plan_items] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');
EXEC(N'ALTER TABLE [dbo].[achievements] ALTER COLUMN [user_id] UNIQUEIDENTIFIER NOT NULL;');

-- Chaves que passam a ser por usuário
EXEC(N'ALTER TABLE [dbo].[settings] DROP CONSTRAINT [settings_pkey];');
EXEC(N'ALTER TABLE [dbo].[settings] ADD CONSTRAINT [settings_pkey] PRIMARY KEY CLUSTERED ([user_id], [key]);');
EXEC(N'ALTER TABLE [dbo].[achievements] DROP CONSTRAINT [achievements_pkey];');
EXEC(N'ALTER TABLE [dbo].[achievements] ADD CONSTRAINT [achievements_pkey] PRIMARY KEY CLUSTERED ([user_id], [code]);');
ALTER TABLE [dbo].[tags] DROP CONSTRAINT [tags_name_key];
EXEC(N'ALTER TABLE [dbo].[tags] ADD CONSTRAINT [tags_user_id_name_key] UNIQUE NONCLUSTERED ([user_id], [name]);');

-- Índices e chaves estrangeiras para users
EXEC(N'CREATE NONCLUSTERED INDEX [tracks_user_id_idx] ON [dbo].[tracks]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [domains_user_id_idx] ON [dbo].[domains]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [topics_user_id_idx] ON [dbo].[topics]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [notes_user_id_idx] ON [dbo].[notes]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [folders_user_id_idx] ON [dbo].[folders]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [note_topics_user_id_idx] ON [dbo].[note_topics]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [note_tags_user_id_idx] ON [dbo].[note_tags]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [card_tags_user_id_idx] ON [dbo].[card_tags]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [cards_user_id_idx] ON [dbo].[cards]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [review_items_user_id_idx] ON [dbo].[review_items]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [card_reviews_user_id_idx] ON [dbo].[card_reviews]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [questions_user_id_idx] ON [dbo].[questions]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [question_options_user_id_idx] ON [dbo].[question_options]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [question_tags_user_id_idx] ON [dbo].[question_tags]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [question_attempts_user_id_idx] ON [dbo].[question_attempts]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [exams_user_id_idx] ON [dbo].[exams]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [exam_questions_user_id_idx] ON [dbo].[exam_questions]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [study_sessions_user_id_idx] ON [dbo].[study_sessions]([user_id]);');
EXEC(N'CREATE NONCLUSTERED INDEX [plan_items_user_id_idx] ON [dbo].[plan_items]([user_id]);');
EXEC(N'ALTER TABLE [dbo].[tracks] ADD CONSTRAINT [tracks_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[domains] ADD CONSTRAINT [domains_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[topics] ADD CONSTRAINT [topics_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[notes] ADD CONSTRAINT [notes_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[folders] ADD CONSTRAINT [folders_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[note_topics] ADD CONSTRAINT [note_topics_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[tags] ADD CONSTRAINT [tags_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[note_tags] ADD CONSTRAINT [note_tags_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[card_tags] ADD CONSTRAINT [card_tags_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[cards] ADD CONSTRAINT [cards_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[review_items] ADD CONSTRAINT [review_items_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[card_reviews] ADD CONSTRAINT [card_reviews_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[questions] ADD CONSTRAINT [questions_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[question_options] ADD CONSTRAINT [question_options_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[question_tags] ADD CONSTRAINT [question_tags_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[question_attempts] ADD CONSTRAINT [question_attempts_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[exams] ADD CONSTRAINT [exams_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[exam_questions] ADD CONSTRAINT [exam_questions_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[study_sessions] ADD CONSTRAINT [study_sessions_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[settings] ADD CONSTRAINT [settings_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[plan_items] ADD CONSTRAINT [plan_items_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');
EXEC(N'ALTER TABLE [dbo].[achievements] ADD CONSTRAINT [achievements_user_id_fkey] FOREIGN KEY ([user_id]) REFERENCES [dbo].[users]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;');

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH
