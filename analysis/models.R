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

discovery <- with_factors(read_table("discoverability")) %>% mutate(hidden_z = as.numeric(scale(hidden_kinds)))
participants <- read_table("participants") %>% mutate(condition = factor(condition, levels = c("guide", "assistant")))

# RQ1 (main): does the assistant help people discover hidden interactions better than the
# guide, and does that gap grow as more of the dashboard is hidden?
fit("RQ1 (primary): used and aware of it", glmer(used_and_aware ~ condition * hidden_z + (1 | participant) + (1 | dashboardId) + (1 | interaction), data = filter(discovery, !is.na(used_and_aware)), family = binomial))
fit("RQ1: hidden interaction used", glmer(used ~ condition * hidden_z + (1 | participant) + (1 | dashboardId) + (1 | interaction), data = discovery, family = binomial))
fit("RQ1: time to first use", lmer(log(time_to_first_use_s) ~ condition * hidden_z + (1 | participant) + (1 | dashboardId) + (1 | interaction), data = filter(discovery, used == 1)))

# RQ2: initial learnability. Do people get faster and more accurate from the first task to the last?
learning <- filter(tasks, exited == 0, task_restarted == 0)
fit("RQ2: time on correct tasks", lmer(log(time_on_task_s) ~ condition * task_position + (1 | participant) + (1 | dashboardId) + (1 | task_type), data = filter(learning, outcome == "correct")))
fit("RQ2: correct", glmer(correct ~ condition * task_position + (1 | participant) + (1 | dashboardId) + (1 | task_type), data = learning, family = binomial))
fit("RQ2: skipped", glmer(skipped ~ condition * task_position + (1 | participant) + (1 | dashboardId) + (1 | task_type), data = learning, family = binomial))

# Secondary results, below. The data is logged either way.
fit("SUS (once per participant, whole system)", lm(sus ~ condition, data = participants))
fit("Workload (NASA-TLX raw)", lmer(tlx_raw ~ condition * level + (1 | participant) + (1 | dashboardId), data = questionnaires))

# Secondary: AI answer accuracy by level, once two coders have rated ai_responses.csv.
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

# Secondary: number of input modalities per dashboard, assistant condition only.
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

# Plot: share of hidden interactions used and known about, by how many the dashboard hides.
percent <- discovery %>% filter(!is.na(used_and_aware)) %>% group_by(condition, hidden_kinds) %>% summarise(percent_used = 100 * mean(used_and_aware), .groups = "drop")
plot <- ggplot(percent, aes(hidden_kinds, percent_used, colour = condition, group = condition)) +
  geom_line() +
  geom_point() +
  ylim(0, 100) +
  labs(x = "Kinds of hidden interaction on the dashboard", y = "% used and aware", colour = "Condition")
ggsave(file.path(tables, "discovery.png"), plot, width = 6, height = 4, dpi = 150)
cat("\nSaved", file.path(tables, "discovery.png"), "\n")
