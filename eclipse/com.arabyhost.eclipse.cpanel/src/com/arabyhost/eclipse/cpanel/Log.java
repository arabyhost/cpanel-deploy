package com.arabyhost.eclipse.cpanel;

import java.util.function.Consumer;
import org.eclipse.ui.console.ConsolePlugin;
import org.eclipse.ui.console.IConsole;
import org.eclipse.ui.console.IConsoleManager;
import org.eclipse.ui.console.MessageConsole;
import org.eclipse.ui.console.MessageConsoleStream;

/** The plug-in's own page in the Console view. */
final class Log {

    static final String NAME = "cPanel";

    private Log() {
    }

    static Consumer<String> show() {
        IConsoleManager consoles = ConsolePlugin.getDefault().getConsoleManager();
        MessageConsole ours = null;
        for (IConsole console : consoles.getConsoles()) {
            if (console instanceof MessageConsole && console.getName().equals(NAME)) {
                ours = (MessageConsole) console;
            }
        }
        if (ours == null) {
            ours = new MessageConsole(NAME, null);
            consoles.addConsoles(new IConsole[] {ours});
        }
        consoles.showConsoleView(ours);
        MessageConsoleStream stream = ours.newMessageStream();
        return stream::println;
    }
}
