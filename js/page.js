/**
 * SPDX-FileCopyrightText: 2026 ArabyHost
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
document.addEventListener('DOMContentLoaded', () => {
	'use strict'

	const form = document.getElementById('de-add')
	const list = document.getElementById('de-list')
	const answer = document.getElementById('de-answer')
	const empty = document.getElementById('de-empty')
	const blank = document.getElementById('de-new').content.querySelector('.de-row')
	const wrong = t('domain_expiry', 'Something went wrong. Reload the page and try again.')
	const removeName = t('domain_expiry', 'Remove %s')

	async function ask(method, path, body) {
		const response = await fetch(OC.generateUrl('/apps/domain_expiry' + path), {
			method,
			headers: { 'Content-Type': 'application/json', Accept: 'application/json', requesttoken: OC.requestToken },
			body: body === undefined ? undefined : JSON.stringify(body),
		})

		if (!response.ok) {
			throw new Error('HTTP ' + response.status)
		}

		return response.json()
	}

	function fill(item, row) {
		item.dataset.id = row.id
		item.toggleAttribute('data-waiting', row.waiting)
		item.querySelector('.de-mark').dataset.state = row.state
		item.querySelector('.de-name bdi').textContent = row.name
		item.querySelector('.de-registrar').textContent = row.registrar
		item.querySelector('.de-days').textContent = row.left
		item.querySelector('.de-expires').textContent = row.expires
		item.querySelector('.de-trouble').textContent = row.trouble
		item.querySelector('.de-remove').setAttribute('aria-label', removeName.replace('%s', row.name))
	}

	/** Asks for the dates that are not read yet, one after the other, so that no registry gets many questions at once. */
	let reading = false
	async function readWaiting() {
		if (reading) {
			return
		}

		reading = true

		try {
			for (let item; (item = list.querySelector('[data-waiting]'));) {
				const { row } = await ask('POST', '/domains/' + item.dataset.id + '/read')
				item.removeAttribute('data-waiting')

				if (row) {
					fill(item, row)
				} else {
					// Not a domain, or the same one as "www." of another row.
					item.remove()
				}
			}
		} catch {
			answer.textContent = wrong
		}

		reading = false
		empty.hidden = list.children.length > 0
	}

	form.addEventListener('submit', async (event) => {
		event.preventDefault()
		const button = form.querySelector('button')
		button.disabled = true
		answer.textContent = ''

		try {
			const { rows, text } = await ask('POST', '/domains', { text: form.elements.text.value })
			answer.textContent = text

			for (const row of rows) {
				const item = blank.cloneNode(true)
				fill(item, row)
				list.append(item)
			}

			if (rows.length > 0) {
				form.elements.text.value = ''
				empty.hidden = true
			}
		} catch {
			answer.textContent = wrong
		}

		button.disabled = false
		readWaiting()
	})

	form.elements.text.addEventListener('keydown', (event) => {
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault()
			form.requestSubmit()
		}
	})

	list.addEventListener('click', async (event) => {
		const button = event.target.closest('.de-remove')

		if (!button) {
			return
		}

		const item = button.closest('.de-row')
		button.disabled = true

		try {
			await ask('DELETE', '/domains/' + item.dataset.id)
			item.remove()
			empty.hidden = list.children.length > 0
			form.elements.text.focus()
		} catch {
			button.disabled = false
			answer.textContent = wrong
		}
	})

	readWaiting()
})
