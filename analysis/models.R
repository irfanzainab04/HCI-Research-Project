# Analysis skeleton for the Dashboard Assistant Study.
#
# Usage, from the repository root:
#   Rscript analysis/models.R analysis/tables
#
# Needs: install.packages(c("lme4", "tidyverse"))
# Each model runs inside fit(), so one model that cannot be estimated (for
# example on too little pilot data) is reported and the others still run.

suppressPackageStartupMessages({
  library(lme4)
  library(tidyverse)
})

args <- commandArgs(trailingOnly = TRUE)
tables <- if (length(args) > 0) args[1] else "analysis/tables"
read_table <- function(name) read_csv(file.path(tables, paste0(name, ".csv")), show_col_types = FALSE)
LEVELS <- c("low", "medium", "high")
with_factors <- function(d) mutate(d, level = factor(level, levels = LEVELS), condition = factor(condition, levels = c("guide", "assistant")))

fit <- function(label, expr) {
  cat("\n==========", label, "==========\n")
  tryCatch(print(summary(expr)), error = function(e) cat("Could not fit:", conditionMessage(e), "\n"))
}

tasks <- with_factors(read_table("tasks"))
questionnaires <- with_factors(read_table("questionnaires"))
ai <- read_table("ai_responses") %>% mutate(level = factor(level, levels = LEVELS))

# RQ1 and RQ2: correctness and speed, and whether the assistant's advantage grows with complexity.
fit("Correctness", glmer(correct ~ condition * level + (1 | participant) + (1 | dashboardId), data = tasks, family = binomial))
fit("Time on correct tasks", lmer(log(time_to_submit_s) ~ condition * level + (1 | participant) + (1 | dashboardId), data = filter(tasks, correct == 1)))
fit("SUS", lmer(sus ~ condition * level + (1 | participant) + (1 | dashboardId), data = questionnaires))

# RQ3: AI answer accuracy by level, once two coders have rated ai_responses.csv.
coded <- ai %>% filter(!is.na(coder1_rating), coder1_rating != "")
if (nrow(coded) > 0) {
  coded <- mutate(coded, correct_ai = as.integer(coder1_rating == "correct"))
  fit("AI accuracy", glmer(correct_ai ~ level + (1 | participant) + (1 | dashboardId), data = coded, family = binomial))

  # Cohen's kappa between the two coders.
  both <- filter(coded, !is.na(coder2_rating), coder2_rating != "")
  if (nrow(both) > 0) {
    categories <- sort(unique(c(both$coder1_rating, both$coder2_rating)))
    agreement <- table(factor(both$coder1_rating, categories), factor(both$coder2_rating, categories))
    n <- sum(agreement)
    observed <- sum(diag(agreement)) / n
    expected <- sum(rowSums(agreement) * colSums(agreement)) / n^2
    cat("\nCohen's kappa:", (observed - expected) / (1 - expected), "\n")
  }
} else {
  cat("\nAI accuracy and kappa skipped: ai_responses.csv has no coder ratings yet.\n")
}

# RQ4: number of input modalities per dashboard, assistant condition only.
modalities <- tasks %>%
  filter(condition == "assistant") %>%
  separate_rows(modalities_used, sep = ";") %>%
  filter(!is.na(modalities_used), modalities_used != "") %>%
  distinct(participant, dashboardId, level, modalities_used) %>%
  count(participant, dashboardId, level, name = "n_modalities") %>%
  right_join(distinct(filter(tasks, condition == "assistant"), participant, dashboardId, level),
             by = c("participant", "dashboardId", "level")) %>%
  mutate(n_modalities = replace_na(n_modalities, 0L))
fit("Modalities by level", glmer(n_modalities ~ level + (1 | participant) + (1 | dashboardId), data = modalities, family = poisson))

# Plot: percent correct by level, one line per condition.
percent <- tasks %>% group_by(condition, level) %>% summarise(percent_correct = 100 * mean(correct), .groups = "drop")
plot <- ggplot(percent, aes(level, percent_correct, colour = condition, group = condition)) +
  geom_line() +
  geom_point() +
  ylim(0, 100) +
  labs(x = "Dashboard complexity", y = "% correct", colour = "Condition")
ggsave(file.path(tables, "percent_correct.png"), plot, width = 6, height = 4, dpi = 150)
cat("\nSaved", file.path(tables, "percent_correct.png"), "\n")
