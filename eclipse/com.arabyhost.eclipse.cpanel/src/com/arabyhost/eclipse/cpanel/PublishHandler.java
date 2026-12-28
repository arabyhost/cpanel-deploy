package com.arabyhost.eclipse.cpanel;

import com.arabyhost.cpanel.NotDone;
import org.eclipse.core.commands.AbstractHandler;
import org.eclipse.core.commands.ExecutionEvent;
import org.eclipse.core.commands.ExecutionException;
import org.eclipse.core.resources.IContainer;
import org.eclipse.core.resources.IResource;
import org.eclipse.core.runtime.Adapters;
import org.eclipse.core.runtime.IStatus;
import org.eclipse.core.runtime.Platform;
import org.eclipse.jface.dialogs.ErrorDialog;
import org.eclipse.jface.dialogs.MessageDialog;
import org.eclipse.jface.window.Window;
import org.eclipse.swt.widgets.Shell;
import org.eclipse.ui.handlers.HandlerUtil;
import org.eclipse.ui.ide.IDE;

/** "Publish to cPanel..." in the menu of a folder or project. */
public final class PublishHandler extends AbstractHandler {

    @Override
    public Object execute(ExecutionEvent event) throws ExecutionException {
        Shell shell = HandlerUtil.getActiveShellChecked(event);
        IResource chosen = Adapters.adapt(HandlerUtil.getCurrentStructuredSelection(event).getFirstElement(), IResource.class);
        IContainer folder = chosen instanceof IContainer ? (IContainer) chosen : chosen == null ? null : chosen.getParent();
        if (folder == null || !folder.isAccessible() || folder.getType() == IResource.ROOT) {
            return null;
        }
        if (!IDE.saveAllEditors(new IResource[] {folder}, true)) {
            return null;
        }
        PublishDialog dialog = new PublishDialog(shell, folder, Settings.of(folder));
        if (dialog.open() != Window.OK) {
            return null;
        }
        Settings settings = dialog.settings();
        try {
            settings.save(folder);
        } catch (NotDone e) {
            MessageDialog.openError(shell, Texts.get("title"), e.getMessage());
            return null;
        }
        IStatus kept = settings.keepToken();
        if (!kept.isOK()) {
            Platform.getLog(PublishHandler.class).log(kept);
            ErrorDialog.openError(shell, Texts.get("title"), null, kept);
        }
        new PublishJob(folder, settings, Log.show()).schedule();
        return null;
    }
}
