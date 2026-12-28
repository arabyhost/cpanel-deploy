package com.arabyhost.eclipse.cpanel;

import org.eclipse.core.resources.IContainer;
import org.eclipse.core.resources.IProject;
import org.eclipse.core.runtime.CoreException;
import org.eclipse.core.runtime.Path;
import org.eclipse.jface.dialogs.IDialogConstants;
import org.eclipse.jface.dialogs.IMessageProvider;
import org.eclipse.jface.dialogs.TitleAreaDialog;
import org.eclipse.jface.layout.GridDataFactory;
import org.eclipse.jface.layout.GridLayoutFactory;
import org.eclipse.swt.SWT;
import org.eclipse.swt.widgets.Button;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.Control;
import org.eclipse.swt.widgets.Label;
import org.eclipse.swt.widgets.Shell;
import org.eclipse.swt.widgets.Text;

/** Asks where the folder goes. The answers of the last time are there already. */
final class PublishDialog extends TitleAreaDialog {

    private final IContainer folder;
    private final Settings settings;
    private Text host;
    private Text username;
    private Text token;
    private Button keep;
    private Text target;
    private Text leaveOut;
    private Label size;

    PublishDialog(Shell shell, IContainer folder, Settings settings) {
        super(shell);
        this.folder = folder;
        this.settings = settings;
        setHelpAvailable(false);
    }

    @Override
    protected boolean isResizable() {
        return true;
    }

    @Override
    protected void configureShell(Shell shell) {
        super.configureShell(shell);
        shell.setText(Texts.get("title"));
    }

    @Override
    protected Control createDialogArea(Composite parent) {
        Composite area = (Composite) super.createDialogArea(parent);
        Composite page = new Composite(area, SWT.NONE);
        GridLayoutFactory.swtDefaults().numColumns(2).margins(12, 12).spacing(10, 8).applyTo(page);
        GridDataFactory.fillDefaults().grab(true, true).applyTo(page);

        host = field(page, "host", settings.host, SWT.NONE);
        host.setMessage("server.example.com");
        username = field(page, "username", settings.username, SWT.NONE);
        token = field(page, "token", settings.token, SWT.PASSWORD);
        note(page, "tokenNote");
        new Label(page, SWT.NONE);
        keep = new Button(page, SWT.CHECK);
        keep.setText(Texts.get("keep"));
        keep.setSelection(true);
        target = field(page, "target", settings.target, SWT.NONE);
        target.setMessage("public_html");
        leaveOut = field(page, "leaveOut", settings.leaveOut, SWT.NONE);
        size = note(page, "");

        setTitle(Texts.get("heading", folder.getFullPath().makeRelative()));
        host.addModifyListener(event -> other());
        username.addModifyListener(event -> other());
        for (Text field : new Text[] {token, target}) {
            field.addModifyListener(event -> check());
        }
        leaveOut.addModifyListener(event -> count());
        return area;
    }

    private Text field(Composite page, String key, String value, int style) {
        Label label = new Label(page, SWT.NONE);
        label.setText(Texts.get(key));
        Text text = new Text(page, SWT.SINGLE | SWT.BORDER | style);
        text.setText(value);
        GridDataFactory.fillDefaults().align(SWT.FILL, SWT.CENTER).grab(true, false).hint(convertWidthInCharsToPixels(56), SWT.DEFAULT).applyTo(text);
        return text;
    }

    private static Label note(Composite page, String key) {
        new Label(page, SWT.NONE);
        Label note = new Label(page, SWT.WRAP);
        note.setText(key.isEmpty() ? "" : Texts.get(key));
        GridDataFactory.fillDefaults().grab(true, false).applyTo(note);
        return note;
    }

    @Override
    protected void createButtonsForButtonBar(Composite parent) {
        createButton(parent, IDialogConstants.OK_ID, Texts.get("publish"), true);
        createButton(parent, IDialogConstants.CANCEL_ID, IDialogConstants.CANCEL_LABEL, false);
        count();
        check();
        (settings.host.isEmpty() ? host : settings.token.isEmpty() ? token : target).setFocus();
    }

    /** Another account has another token. */
    private void other() {
        read();
        String kept = settings.readToken();
        if (!kept.isEmpty()) {
            token.setText(kept);
        }
        check();
    }

    private void read() {
        settings.host = host.getText().trim();
        settings.username = username.getText().trim();
        settings.token = token.getText().trim();
        settings.keepToken = keep.getSelection();
        settings.target = target.getText().trim();
        settings.leaveOut = leaveOut.getText().trim();
    }

    private void check() {
        read();
        String trouble = settings.trouble();
        getButton(IDialogConstants.OK_ID).setEnabled(trouble == null);
        setErrorMessage(trouble == null || trouble.isEmpty() ? null : trouble);
        if (sources()) {
            setMessage(Texts.get("sources"), IMessageProvider.WARNING);
        } else {
            setMessage(Texts.get("message"));
        }
    }

    /** A whole Java project holds the source code too, which seldom belongs on a website. */
    private boolean sources() {
        return folder instanceof IProject && folder.getFile(new Path(".classpath")).exists();
    }

    private void count() {
        try {
            Selection selection = Selection.of(folder, leaveOut.getText());
            size.setText(Texts.get("size", selection.files.size(), Selection.size(selection.bytes)));
        } catch (CoreException e) {
            size.setText(e.getStatus().getMessage());
        }
    }

    @Override
    protected void okPressed() {
        read();
        super.okPressed();
    }

    Settings settings() {
        return settings;
    }
}
