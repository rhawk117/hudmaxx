SHELL := /usr/bin/env bash
BUN ?= bun
.DEFAULT_GOAL := help

.PHONY: help sync format lint typecheck test validate

help: ## Show available targets
	@awk 'BEGIN {FS = ":.*## "; printf "Usage: make <target>\n\nTargets:\n"} /^[a-zA-Z0-9_.-]+:.*## / {printf "  %-16s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

sync: ## Install dependencies exactly as locked in bun.lock
	$(BUN) install --frozen-lockfile

format: ## Run the prek format hooks on all files
	$(BUN) run format

lint: ## Run the prek lint hooks on all files
	$(BUN) run lint

typecheck: ## Run tsc for typechecking
	$(BUN) run typecheck

test: ## Run the plugin tests (claude plugin test .) and the shell-script tests (bun test)
	$(BUN) run test
	$(BUN) run test:scripts

validate: ## Validate the plugin manifest strictly (claude plugin validate --strict)
	claude plugin validate --strict .
